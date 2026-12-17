const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');

function harness() {
  const state = {},
    messages = [],
    triggers = [],
    responses = [];
  const context = vm.createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => state[k],
        setProperties: (s) => Object.assign(state, s),
      }),
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    UrlFetchApp: {
      fetch(url) {
        const status = responses.shift() ?? 200;
        return {
          getResponseCode: () => status,
          getContentText: () =>
            url.endsWith('service-check') ? 'OK' : '<title>Pathways</title><div id="root">',
        };
      },
    },
    MailApp: { sendEmail: (to, subject) => messages.push(subject) },
    Utilities: { sleep() {}, formatDate: () => '' },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      newTrigger: (name) => ({
        timeBased() {
          return this;
        },
        everyHours(h) {
          this.hours = h;
          return this;
        },
        create() {
          triggers.push({ ...this, getHandlerFunction: () => name });
        },
      }),
    },
  });
  vm.runInContext(readFileSync('integrations/availability/Code.gs', 'utf8'), context);
  return { state, messages, context, responses, triggers };
}
test('transient failures retry, sustained homepage outage and recovery alert once each', () => {
  const { context: c, responses: r, messages: m } = harness();
  r.push(502, 200, 200);
  c.checkPathways();
  assert.equal(m.length, 0);
  r.push(503, 503, 503, 503);
  c.checkPathways();
  c.checkPathways();
  c.checkPathways();
  assert.equal(m.length, 2);
  assert.match(m[0], /DOWN/);
  assert.match(m[1], /BACK ONLINE/);
});
test('service issue while site is reachable has its own incident and retries until healthy', () => {
  const { context: c, responses: r, messages: m } = harness();
  r.push(200, 503, 503, 200, 503, 503);
  c.checkPathways();
  c.checkPathways();
  c.checkPathways();
  assert.equal(m.length, 2);
  assert.match(m[0], /needs attention/);
  assert.match(m[1], /recovered/);
});
test('missing heartbeat warns, installation is idempotent and simulated mail leaves live state alone', () => {
  const { context: c, messages: m, triggers: t, state: s } = harness();
  c.verifyMonitor();
  assert.match(m[0], /monitoring gap/);
  c.checkPathways();
  c.enableWatchdog();
  c.enableWatchdog();
  assert.equal(t.length, 1);
  assert.equal(t[0].hours, 6);
  const before = { ...s };
  c.testAlerts();
  assert.deepEqual(s, before);
  assert.equal(m.length, 3);
});
test('service drill sends one labeled alert pair without fetching or changing production state', () => {
  const { context: c, state: s, messages: m, responses: r } = harness();
  s.incident = '123';
  s.serviceIncident = '456';
  r.push(500);
  c.testServiceAlerts();
  assert.deepEqual(s, { incident: '123', serviceIncident: '456' });
  assert.deepEqual(r, [500]);
  assert.equal(m.length, 2);
  assert.match(m[0], /^\[TEST\] Pathways service needs attention/);
  assert.match(m[1], /^\[TEST\] Pathways service recovered/);
  assert.equal(m[0].split('#')[1], m[1].split('#')[1]);
});
