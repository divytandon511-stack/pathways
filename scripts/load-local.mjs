// Synthetic local load only. No live URLs or real records.
import { PrismaClient } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const uri = new URL(process.env.DATABASE_URL);
assert.equal(uri.hostname, '127.0.0.1');
assert(uri.pathname.startsWith('/pathways_release_'));
const db = new PrismaClient(),
  n = process.env.PILOT_LOAD === '1' ? 500 : 200;
const cycles = Number(process.env.SOAK_CYCLES || 1);
assert(Number.isInteger(cycles) && cycles >= 1 && cycles <= 10);
const concurrency = 200;
const schools = await Promise.all(
  Array.from({ length: 5 }, (_, i) =>
    db.school.create({ data: { name: 'Synthetic school ' + i } }),
  ),
);
const users = Array.from({ length: n }, (_, i) => ({
  id: randomUUID(),
  name: 'Synthetic ' + i,
  workspaceId: randomUUID(),
  token: randomBytes(32).toString('hex'),
}));

const workspaces = users.map((u) => u.workspaceId);
try {
  await db.workspace.createMany({ data: workspaces.map((id) => ({ id })) });
  await db.account.createMany({
    data: users.map(({ id, name, workspaceId }, i) => ({
      id,
      name,
      workspaceId,
      schoolId: schools[i % schools.length].id,
      role: 'STUDENT',
      email: id + '@example.invalid',
      passwordHash: 'disabled',
    })),
  });
  await db.loginSession.createMany({
    data: users.map(({ id, token }) => ({
      digest: createHash('sha256').update(token).digest('hex'),
      accountId: id,
      expires: new Date(Date.now() + 600000),
    })),
  });
  const assessment = { version: 2, grade: 'passed', subjects: 'arts', goal: 'visual design' };
  for (let i = 0; i < 18; i++) assessment['i' + i] = 3;
  for (let i = 0; i < 12; i++) assessment['q' + i] = 0;
  for (const path of n === 500
    ? ['assessment', ...Array(cycles * 3).fill('state')]
    : ['assessment', 'state']) {
    if (path === 'state' && cycles > 1) await new Promise((resolve) => setTimeout(resolve, 3000));
    const results = [];
    for (let offset = 0; offset < n; offset += concurrency) {
      results.push(
        ...(await Promise.allSettled(
          users.slice(offset, offset + concurrency).map(async (u, i) => {
            const t = performance.now();
            const r = await fetch('http://127.0.0.1:' + Number(process.env.PORT) + '/api/' + path, {
              method: path === 'state' ? 'GET' : 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Pathways': 'web',
                Cookie: 'pathways_session=' + u.token,
              },
              body: path === 'state' ? undefined : JSON.stringify(assessment),
              signal: AbortSignal.timeout(30000),
            });
            assert.equal(r.status, path === 'state' ? 200 : 201);
            if (path === 'state') {
              const state = await r.json();
              assert.equal(state.user.id, u.id);
              assert.equal(state.user.schoolId, schools[(offset + i) % schools.length].id);
              assert.equal(state.assessment.results.length, 60);
            }
            return performance.now() - t;
          }),
        )),
      );
    }
    const ok = results
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value)
      .sort((a, b) => a - b);
    console.log(
      path,
      ok.length,
      'of',
      n,
      'requests passed, p95',
      Math.round(ok[Math.ceil(0.95 * ok.length) - 1]),
      'ms',
    );
    assert.equal(ok.length, n);
    assert.ok(ok[Math.ceil(0.95 * ok.length) - 1] < 10000, 'p95 exceeded the staging threshold');
  }
} finally {
  await db.$transaction([
    db.assessment.deleteMany({ where: { workspaceId: { in: workspaces } } }),
    db.account.deleteMany({ where: { id: { in: users.map((u) => u.id) } } }),
    db.workspace.deleteMany({ where: { id: { in: workspaces } } }),
    db.school.deleteMany({ where: { id: { in: schools.map((s) => s.id) } } }),
  ]);
  await db.$disconnect();
}
