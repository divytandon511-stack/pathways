import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { chromium, firefox, webkit } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { TOTP } from 'otpauth';
const db = new PrismaClient(),
  url = new URL(process.env.DATABASE_URL);
assert(
  ['localhost', '127.0.0.1'].includes(url.hostname) &&
    url.pathname.startsWith('/pathways_release_'),
);
assert(!process.env.PATHWAYS_MAIL_URL);
const base = 'http://127.0.0.1:' + Number(process.env.PORT);
const password = randomUUID(),
  suffix = randomUUID(),
  email = (name) => name + '+' + suffix + '@example.invalid';
async function call(path, user, body, method = body ? 'POST' : 'GET', status = 200) {
  const r = await fetch(base + '/api/' + path, {
    headers: {
      'Content-Type': 'application/json',
      'X-Pathways': 'web',
      Cookie: user?.cookie || '',
    },
    body: body && JSON.stringify(body),
    method,
  });
  if (status) assert.equal(r.status, status, path + ' returned ' + r.status);
  const data = r.headers.get('Content-Type')?.includes('application/json') ? await r.json() : {};
  return { cookie: r.headers.get('set-cookie')?.split(';')[0], data, status: r.status };
}
const register = (name, invitation) =>
  call('auth/register', null, { name, email: email(name), password, schoolName: name, invitation });
for (const path of ['/healthz', '/service-check']) {
  const result = await fetch(base + path);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(await result.text(), 'OK');
}
const warning = { key: 'ops-degraded-v1', hits: 1, expires: new Date(Date.now() + 3600000) };
await db.requestWindow.create({ data: warning });
assert.equal((await fetch(base + '/service-check')).status, 503);
assert.equal((await fetch(base + '/healthz')).status, 200);
await db.requestWindow.delete({ where: { key: warning.key } });
const admin = await register('studio');
const other = await register('garden');
async function join(name, role = 'STUDENT') {
  const invite = await call('invitations', admin, { email: email(name), role });
  return register(name, invite.data.token);
}
const staff = await join('advisor', 'COUNSELOR'),
  a = await join('first'),
  b = await join('second');
await db.schoolReview.create({ data: { schoolId: other.data.schoolId } });
await call('invitations', other, { email: email('another'), role: 'STUDENT' }, 'POST', 403);
const starts = new Date(Math.ceil(Date.now() / 1800000) * 1800000 + 86400000);
await call('slots', staff, { starts, weeks: 3 }, 'POST', 201);
const slots = (await call('state', a)).data.slots;
assert.equal(slots.length, 3);
const book = (i, u, from) => call('slots/' + slots[i].id, u, { booked: true, from }, 'PATCH', 0);
const race = await Promise.all([book(0, a), book(0, b)]);
assert.deepEqual(race.map((r) => r.status).sort(), [204, 409]);
const [winner, loser] = race[0].status === 204 ? [a, b] : [b, a];
assert.equal((await book(1, loser)).status, 204);
assert.equal((await book(1, winner, slots[0].id)).status, 409);
assert.ok((await call('state', winner)).data.slots.find((s) => s.id === slots[0].id).booked);
assert.equal((await book(2, winner, slots[0].id)).status, 204);
console.log('Concurrent booking and atomic reschedule passed');
await call('privacy', b, { action: 'request' }, 'POST', 204);
assert.ok(
  (await call('controls', admin)).data.members.find((m) => m.id === b.data.id).policy.removalAt,
);
const target = 'members/' + b.data.id;
await call(target, other, { password, disabled: true }, 'PATCH', 404);
await call(target, a, { password, disabled: true }, 'PATCH', 403);
await call(target, admin, { password, disabled: true }, 'PATCH', 204);
await call('state', b, null, 'GET', 401);
await call('auth/login', null, { password, email: email('second') }, 'POST', 401);
await call(target, admin, { password, disabled: false }, 'PATCH', 204);
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const otp = new TOTP({ secret }).generate();
const setup = await call('factor', staff, { password, secret, code: otp });
const credentials = { email: email('advisor'), password };
assert.ok((await call('auth/login', null, credentials, 'POST', 202)).data.factorRequired);
await call('auth/login', null, { ...credentials, otp }, 'POST', 401);
const fresh = await call('auth/login', null, { ...credentials, otp: setup.data.recovery });
assert.equal(fresh.data.id, staff.data.id);
await call('state', staff, null, 'GET', 401);
assert.equal((await call('controls', fresh)).data.factor, false);
console.log('School gate, access, MFA, recovery, session revocation passed');
const engines =
  process.env.LOCAL_WEBKIT_ONLY === '1' && !process.env.CI
    ? [chromium, webkit]
    : [chromium, firefox, webkit];
for (const engine of engines) {
  const browser = await engine.launch(
    engine === chromium && process.platform === 'darwin' ? { channel: 'chrome' } : {},
  );
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    async function scan(view) {
      if (engine !== chromium) return;
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      assert.deepEqual(
        violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => [view, v.id, v.nodes.map((n) => n.target)]),
        [],
      );
      for (const v of violations)
        console.log(
          view,
          v.id,
          v.impact,
          v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary.slice(0, 190)]),
        );
    }
    if (engine === webkit)
      await page.route('**/assets/**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        await route.continue();
      });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
    const preview = async (view) => {
      if (!process.env.CI && process.env.PATHWAYS_PREVIEW === '1' && engine === chromium) {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: '.local/studio-' + view + '.png' });
      }
    };
    await page.goto(base);
    await page.getByRole('link', { name: 'Forgot password?' }).waitFor();
    await preview('mobile');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await page.getByLabel('Account email').fill(email('first'));
    await scan('recovery');
    await page.getByRole('link', { name: 'Back to sign in' }).click();
    await click('Create a school workspace');
    await page.getByLabel('School name').waitFor();
    await click('Back to sign in');
    await click('Show password');
    assert.equal(await page.locator('[name=password]').getAttribute('type'), 'text');
    await click('Hide password');
    await page.setViewportSize({ width: 1366, height: 820 });
    await preview('gate');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[name=email]').fill(email('first'));
    await page.keyboard.press('Tab');
    assert(await page.locator('[name=password]').evaluate((el) => el === document.activeElement));
    await page.keyboard.type(password);
    await scan('login');
    await page.locator('[name=password]').press('Enter');
    await page.getByText('Career explorer', { exact: true }).waitFor();
    await preview('explore');
    await page.getByLabel('Search careers').fill('not an occupation');
    await click('Clear filters');
    assert.equal(await page.getByLabel('Search careers').inputValue(), '');
    await click('Assessment');
    for (let i = 0; i < 6; i++) {
      const choices = page.locator('.choices');
      assert.equal(await choices.count(), i < 3 ? 6 : 4);
      for (const row of await choices.all()) await row.locator('button').first().click();
      await click('Continue');
    }
    await click('See my matches');
    await page.getByText('My guidance report').waitFor();
    const width = async () =>
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await width();
    await scan('report');
    await click('Open top roadmap');
    await page.getByText('How the match was calculated').waitFor();
    await width();
    await click('Account');
    await page.getByText('Allow recommendation feedback').waitFor();
    await scan('account');
    await click('Allow recommendation feedback');
    await page.getByText('Withdraw feedback permission').waitFor();
    await width();
    await click('Explore');
    await click('Open top roadmap');
    await click('Useful');
    await page.locator('button[aria-pressed="true"]').filter({ hasText: 'Useful' }).waitFor();
    await click('Account');
    await click('Withdraw feedback permission');
    await page.getByText('Allow recommendation feedback').waitFor();
    const result = (await call('export', a)).data;
    assert.equal(result.preferences.feedback, null);
    assert.equal(result.assessments.length, engines.indexOf(engine) + 1);
    assert.ok(!JSON.stringify(result).includes(password));
    await page.setViewportSize({ width: 1440, height: 960 });
    await click('Compare');
    await page.getByText('Compare routes').waitFor();
    await width();
    await scan('comparison');
    await click('Mentorship');
    await page.getByText('Book a conversation').waitFor();
    await page.getByRole('button', { name: /^Available / }).click();
    await page.getByRole('button', { name: /^All / }).click();
    await preview('mentorship');
    await scan('mentorship');
    await page.getByRole('link', { name: 'Skip to main content' }).focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#workspace').evaluate((el) => el === document.activeElement));
    if (engine === chromium) {
      for (const [name, user] of [
        ['admin', admin],
        ['counselor', fresh],
      ]) {
        await context.clearCookies();
        const [cookieName, value] = user.cookie.split('=');
        await context.addCookies([{ name: cookieName, value, url: base }]);
        await page.goto(base);
        await page.getByText('Career preferences', { exact: true }).waitFor();
        await preview(name);
        await scan(name + ' overview');
        await click('Account');
        await page.getByText(/of 12 scenarios reviewed/).waitFor();
        if (name === 'admin') {
          await page.getByLabel('School review queue').waitFor();
        } else {
          await page
            .getByText(/Build software to help my community/)
            .first()
            .click();
          await click('Show suggested routes');
          await page.getByRole('button', { name: 'Reasonable', exact: true }).first().waitFor();
        }
        await scan(name);
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      'Mobile and desktop, assessment, report, feedback, export and comparison passed',
    );
  } finally {
    await browser.close();
  }
}

// Use disposable records only for the permission and professional review lifecycle.
const reviewPath = 'reviews/' + a.data.id;
const decision = { decision: 'guardian', days: 90, reference: 'CASE-123456', confirmed: true };
try {
  await db.studentReview.create({ data: { accountId: a.data.id } });
  await call('assessment', a, {}, 'POST', 403);
  const pending = (await call('controls', admin)).data.readiness;
  assert.equal(pending.pending, 1);
  assert.equal(pending.existing, 1);
  assert.equal(pending.removals, 1);
  assert.equal((await call('controls', other)).data.readiness.pending, 0);
  assert.equal((await call('controls', fresh)).data.readiness, undefined);
  await call(reviewPath, other, decision, 'PUT', 404);
  await call(reviewPath, a, decision, 'PUT', 403);
  await call(reviewPath, admin, { ...decision, confirmed: false }, 'PUT', 422);
  await call(reviewPath, admin, decision, 'PUT', 204);
  assert.equal((await call('state', a)).data.permission, 'guardian');
  await db.studentReview.update({
    where: { accountId: a.data.id },
    data: { reviewDue: new Date(0) },
  });
  assert.equal((await call('state', a)).data.permission, 'overdue');
  await call('feedback', a, {}, 'PUT', 403);
  assert.equal((await call('controls', admin)).data.readiness.overdue, 1);
  await call(reviewPath, admin, decision, 'PUT', 204);
  await call('withdraw', a, {}, 'POST', 204);
  assert.equal((await call('state', a)).data.permission, 'withdrawn');
  await call('slots/' + slots[0].id, a, { booked: true }, 'PATCH', 403);
  await call('export', a);
  const person = (await call('dashboard', admin)).data.people.find((x) => x.id === a.data.id);
  assert.equal(person.assessments, 0);
  await call('evaluation', a, null, 'GET', 403);
  const { modelVersion, cases } = (await call('evaluation', fresh)).data;
  assert.equal(cases.length, 12);
  await call(
    'evaluation/' + cases[0].key,
    fresh,
    { version: 'old', verdict: 'reasonable' },
    'PUT',
    422,
  );
  const verdict = { version: modelVersion, verdict: 'review' };
  const path = 'evaluation/' + cases[0].key;
  await call(path, admin, verdict, 'PUT', 403);
  await call(path, fresh, verdict, 'PUT', 204);
  assert.equal((await call('evaluation', admin)).data.votes.length, 1);
  assert.equal((await call('evaluation', other)).data.votes.length, 0);
  console.log('Permission expiry, withdrawal, export and reviewer isolation passed');
} finally {
  await db.$disconnect();
}
