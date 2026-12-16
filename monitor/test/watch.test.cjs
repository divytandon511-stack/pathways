const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const handle = require('../api/watch');
const endpoint = 'https://script.google.com/macros/s/mock/exec';
process.env.CRON_SECRET = 'sample';
process.env.PATHWAYS_MAIL_SECRET = 'a'.repeat(64);
process.env.PATHWAYS_MAIL_URL = endpoint;
async function run(t, network, { testMode = false, probe = false, auth = true } = {}) {
  t.mock.method(global, 'fetch', network);
  t.mock.method(global, 'setTimeout', (fn) => queueMicrotask(fn));
  const req = {
    method: testMode ? 'POST' : 'GET',
    headers: {
      authorization: auth ? 'Bearer sample' : '',
      'x-pathways-test': testMode ? 'outage' : '',
    },
    query: probe ? { probe: '1' } : {},
  };
  const res = {
    setHeader() {},
    status(n) {
      this.code = n;
      return this;
    },
    end() {},
    json(x) {
      this.body = x;
    },
  };
  await handle(req, res);
  return res;
}
test('test mode uses only the signed sender with one fixed recipient', async (t) => {
  const calls = [];
  const r = await run(
    t,
    async (url, opt) => {
      calls.push({ url, opt });
      return Response.json({ ok: true });
    },
    { testMode: true },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, endpoint);
  const { payload, signature } = JSON.parse(calls[0].opt.body);
  assert.equal(
    signature,
    createHmac('sha256', process.env.PATHWAYS_MAIL_SECRET).update(payload).digest('base64'),
  );
  const m = JSON.parse(payload);
  assert.equal(m.to, 'divytandon511@gmail.com');
  assert.match(m.subject, /^\[TEST\]/);
  assert.ok(m.subject.endsWith(r.body.id));
  assert.equal(r.code, 200);
});
test('scheduler emails once after two failed health probes even if Render never responds', async (t) => {
  const calls = [];
  const r = await run(t, async (url, options) => {
    calls.push(url);
    if (url !== endpoint) throw Error();
    assert.ok(!options.body.includes('[TEST]'));
    return Response.json({ ok: true });
  });
  assert.deepEqual(
    calls.map((x) => new URL(x).pathname),
    ['/healthz', '/healthz', '/macros/s/mock/exec'],
  );
  assert.equal(r.code, 503);
  assert.equal(r.body.acknowledged, true);
});
test('probe is silent during an outage', async (t) => {
  let n = 0;
  await run(
    t,
    async () => {
      n++;
      throw Error();
    },
    { probe: true },
  );
  assert.equal(n, 2);
});
test('unauthorized simulation cannot send', async (t) => {
  let n = 0;
  const r = await run(
    t,
    async () => {
      n++;
    },
    { testMode: true, auth: false },
  );
  assert.equal(r.code, 404);
  assert.equal(n, 0);
});
test('a negative mail acknowledgement fails the rehearsal', async (t) => {
  const r = await run(t, async () => Response.json({ ok: false }), { testMode: true });
  assert.equal(r.code, 503);
  assert.equal(r.body.acknowledged, false);
});
test('temporary outage recovers without mail', async (t) => {
  let n = 0;
  const r = await run(t, async () => {
    if (++n === 1) throw Error();
    return n === 2
      ? new Response('OK')
      : Response.json({ slot: new Date().toISOString(), verified: true });
  });
  assert.equal(n, 3);
  assert.equal(r.code, 200);
});
test('a missing backup receipt does not trigger a duplicate outage email', async (t) => {
  let n = 0;
  const r = await run(t, async () =>
    ++n === 1
      ? new Response('OK')
      : Response.json({ slot: new Date().toISOString(), verified: false }, { status: 503 }),
  );
  assert.equal(n, 2);
  assert.equal(r.code, 503);
});
