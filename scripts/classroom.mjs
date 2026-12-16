import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const u = new URL(process.env.DATABASE_URL);
assert(u.hostname === '127.0.0.1' && u.pathname.startsWith('/pathways_release_'));
const db = new PrismaClient(),
  tag = randomUUID(),
  password = randomUUID();
const request = async (path, body) =>
  fetch('http://127.0.0.1:' + Number(process.env.PORT) + '/api/auth/' + path, {
    method: 'POST',
    headers: { 'X-Pathways': 'web', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const email = (i) => tag + '-' + i + '@example.invalid';
const accounts = [];
try {
  for (let i = 0; i < 3; i++) {
    const r = await request('register', {
      email: email(i),
      password,
      name: 'Test',
      schoolName: 'Session validation',
    });
    assert.equal(r.status, 200);
    accounts.push(await r.json());
  }
  for (let i = 0; i < 30; i++) {
    const r = await request('login', { email: email(i % 3), password });
    assert.equal(r.status, 200);
    await r.arrayBuffer();
  }
  const denied = await request('login', { email: email(0), password: 'incorrect' });
  assert.equal(denied.status, 401);
  console.log('30 sign-ins across three accounts on one shared IP passed');
} finally {
  await db.$transaction([
    db.account.deleteMany({ where: { id: { in: accounts.map((x) => x.id) } } }),
    db.school.deleteMany({ where: { id: { in: accounts.map((x) => x.schoolId) } } }),
    db.workspace.deleteMany({ where: { id: { in: accounts.map((x) => x.workspaceId) } } }),
  ]);
  await db.$disconnect();
}
