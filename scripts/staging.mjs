import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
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
const browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chrome' } : {});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
  await page.goto(base);
  await page.locator('[name=email]').fill(email('first'));
  await page.locator('[name=password]').fill(password);
  await click('Sign in');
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
  await click('Open top roadmap');
  await page.getByText('How the match was calculated').waitFor();
  await width();
  await click('Account');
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
  assert.equal(result.assessments.length, 1);
  assert.ok(!JSON.stringify(result).includes(password));
  await page.setViewportSize({ width: 1440, height: 960 });
  await click('Compare');
  await page.getByText('Compare routes').waitFor();
  await width();
  await click('Mentorship');
  await page.getByText('Book a conversation').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Mobile and desktop Chromium, assessment, report, feedback, export and comparison passed',
  );
} finally {
  await browser.close();
}

// Use disposable records only for the permission and professional review lifecycle.
const reviewPath = 'reviews/' + a.data.id;
const decision = { decision: 'guardian', days: 90, reference: 'CASE-123456', confirmed: true };
try {
  await db.studentReview.create({ data: { accountId: a.data.id } });
  await call('assessment', a, {}, 'POST', 403);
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
  await call(reviewPath, admin, decision, 'PUT', 204);
  await call('withdraw', a, {}, 'POST', 204);
  assert.equal((await call('state', a)).data.permission, 'withdrawn');
  await call('slots/' + slots[0].id, a, { booked: true }, 'PATCH', 403);
  await call('export', a);
  const person = (await call('dashboard', admin)).data.people.find((x) => x.id === a.data.id);
  assert.equal(person.assessments, 0);
  await call('evaluation', a, null, 'GET', 403);
  const { modelVersion, cases } = (await call('evaluation', fresh)).data;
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
