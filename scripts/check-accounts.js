// Run against a local, migrated, running instance using the same DATABASE_URL.
import 'dotenv/config';
if (!['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname))
  throw Error('Use a local test database.');
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
const tag = randomUUID();
const password = randomUUID();
const email = (name) => name + '+' + tag + '@example.invalid';
const adminBody = (name) => ({ name, schoolName: name, email: email(name), password });
async function request(path, { method = 'GET', body, cookie, status = 200 } = {}) {
  const res = await fetch('http://127.0.0.1:' + (process.env.PORT || 3100) + '/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Pathways': 'web',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.text();
  assert.equal(res.status, status, path + ' ' + data);
  return {
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    data:
      data && res.headers.get('content-type')?.includes('application/json') ? JSON.parse(data) : null,
  };
}
async function register(body, status = 200) {
  return request('auth/register', { method: 'POST', body, status });
}
async function invite(admin, name, role) {
  const { data } = await request('invitations', {
    cookie: admin.cookie,
    method: 'POST',
    body: { email: email(name), role },
  });
  return { name, email: email(name), password, invitation: data.token };
}
try {
  await request('state', { status: 401 });
  const admin = await register(adminBody('school-a')),
    other = await register(adminBody('school-b'));
  assert.equal(admin.data.passwordHash, undefined);
  const base = 'http://127.0.0.1:' + (process.env.PORT || 3100) + '/api/';
  const headers = { Cookie: admin.cookie, 'X-Pathways': 'web', 'Content-Type': 'application/json' };
  const me = await fetch(base+'auth/me', {headers});
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.match(me.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(me.headers.get('x-powered-by'), null);
  assert.equal((await fetch(base+'state',{headers:{...headers,'X-Pathways-Account':other.data.id}})).status,401);
  assert.equal((await fetch(base+'auth/logout',{method:'POST',headers:{Cookie:admin.cookie}})).status,403);
  assert.equal((await fetch(base+'auth/logout',{method:'POST',headers:{...headers,'Sec-Fetch-Site':'cross-site'}})).status,403);
  const invitation = await invite(admin, 'student', 'STUDENT');
  await register({ ...invitation, email: email('wrong') }, 400);
  const student = await register({ ...invitation, role: 'SCHOOL_ADMIN' });
  assert.equal(student.data.role, 'STUDENT');
  await register(invitation, 400);
  const outsider = await register(await invite(other, 'outsider', 'STUDENT'));
  const counselor = await register(await invite(admin, 'counselor', 'COUNSELOR'));
  await request('school', { cookie: student.cookie, status: 403 });
  await request('invitations', { cookie: counselor.cookie, method: 'POST', body: {}, status: 403 });
  await request('assessment', { cookie: admin.cookie, method: 'POST', body: {}, status: 403 });
  const starts = new Date(Math.ceil(Date.now() / 1800000) * 1800000 + 86400000);
  await request('slots', { method: 'POST', cookie: counselor.cookie, body: { starts }, status: 201 });
  const slot = (await request('state', { cookie: student.cookie })).data.slots[0];
  assert.ok(slot);
  assert.equal((await request('state', { cookie: outsider.cookie })).data.slots.length, 0);
  const book = (cookie, booked, status) =>
    request('slots/' + slot.id, { method: 'PATCH', cookie, body: { booked }, status });
  await book(outsider.cookie, true, 409);
  const report = async (user) => (await request('dashboard', { cookie: user.cookie })).data;
  await request('dashboard', { cookie: student.cookie, status: 403 });
  assert.equal((await report(counselor)).people.length, 0);
  const assessment = { version: 2, grade: 'passed', subjects: 'arts', goal: 'visual design' };
  for (let i = 0; i < 18; i++) assessment['i' + i] = i % 6 === 2 ? 5 : 2;
  for (let i = 0; i < 12; i++) assessment['q' + i] = 0;
  await request('assessment', { cookie: student.cookie, method: 'POST', body: assessment, status: 201 });
  const state = (await request('state', { cookie: student.cookie })).data;
  assert.equal(state.assessment.results.length, 60);
  assert.equal(state.summary.ratings[2], 5);
  await request('progress/graphic', {
    cookie: student.cookie,
    method: 'PUT',
    body: { step: 1, done: true },
    status: 204,
  });
  await request('progress/graphic', {
    cookie: counselor.cookie,
    method: 'PUT',
    body: { step: 1, done: true },
    status: 403,
  });
  assert.equal((await report(other)).participants, 0);
  assert.equal((await report(admin)).participants, 1);
  await book(student.cookie, true, 204);
  const assigned = (await report(counselor)).people;
  assert.equal(assigned.length, 1);
  assert.equal(assigned[0].milestones, 1);
  assert.equal(assigned[0].email, undefined);
  assert.equal(assigned[0].answers, undefined);
  const reservationId = (await request('state',{cookie:counselor.cookie})).data.slots[0].reservationId;
  assert.ok(reservationId);
  await request('slots/' + slot.id + '/notes', {
    method: 'POST',
    cookie: counselor.cookie,
    body: { reservationId, text: 'Explore a route' },
    status: 201,
  });
  assert.equal(
    (await request('state', { cookie: student.cookie })).data.slots[0].logs[0].text,
    'Explore a route',
  );
  assert.equal((await request('school', { cookie: admin.cookie })).data.bookings, 1);
  assert.equal((await request('school', { cookie: other.cookie })).data.bookings, 0);
  await book(student.cookie, false, 204);
  assert.equal((await report(counselor)).people.length, 0);
  await book(student.cookie, true, 204);
  await request('slots/'+slot.id+'/notes', {
    method:'POST',cookie:counselor.cookie,body:{reservationId,text:'Outdated draft'},status:409
  });
  assert.deepEqual((await request('state', { cookie: student.cookie })).data.slots[0].logs, []);
  await request('auth/logout', { method: 'POST', cookie: student.cookie, status: 204 });
  await request('auth/me', { cookie: student.cookie, status: 401 });
  await request('auth/login', {
    method: 'POST',
    body: { email: student.data.email, password: 'wrong' },
    status: 401,
  });
  const login = await request('auth/login', {
    method: 'POST',
    body: { email: student.data.email, password },
  });
  assert.equal((await request('auth/me', { cookie: login.cookie })).data.id, student.data.id);
  console.log('Passed account, session, role, invitation, booking, note and school isolation checks.');
} finally {
  const users = await db.account.findMany({
    where: { email: { endsWith: '+' + tag + '@example.invalid' } },
  });
  const ids = users.map((u) => u.id),
    schools = users.map((u) => u.schoolId);
  await db.$transaction([
    db.meetingNote.deleteMany({ where: { reservation: { studentId: { in: ids } } } }),
    db.reservation.deleteMany({ where: { studentId: { in: ids } } }),
    db.appointment.deleteMany({ where: { counselorId: { in: ids } } }),
    db.invitation.deleteMany({ where: { schoolId: { in: schools } } }),
    db.account.deleteMany({ where: { id: { in: ids } } }),
    db.school.deleteMany({ where: { id: { in: schools } } }),
    db.workspace.deleteMany({ where: { id: { in: users.map((u) => u.workspaceId) } } }),
  ]);
  await db.$disconnect();
}
