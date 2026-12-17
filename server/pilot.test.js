import test from 'node:test';
import assert from 'node:assert/strict';
import { validDecision, status, permitted, reviewCases, modelVersion } from './reviews.js';
import { latestSlot, evidence, recordBackup } from './overnight.js';
import { vacancyCount } from './market.js';
test('expired and absent evidence are not approval', () => {
  assert.equal(status(null), 'existing');
  for (const decision of ['pending', 'withdrawn', 'unknown', 'adult', 'guardian']) {
    assert.equal(permitted(status({ decision, reviewDue: new Date(0) })), false);
  }
  assert.equal(status({ decision: 'guardian', reviewDue: new Date(2) }, new Date(1)), 'guardian');
  assert.ok(!validDecision('adult', 'user@example.com', 30));
  assert.ok(!validDecision('guardian', 'CASE-123456', 366));
  assert.ok(validDecision('guardian', 'CASE-123456', 90));
});
test('review scenarios cover all three stages with unique keys', () => {
  assert.match(modelVersion, /^[a-f0-9]{16}$/);
  assert.equal(new Set(reviewCases.map((c) => c.key)).size, 12);
  assert.equal(new Set(reviewCases.map((c) => c.stage)).size, 3);
  for (const c of reviewCases) assert.equal(new Set(c.paths.map((x) => x.title)).size, 3);
});
test('NCS parser discards unrelated, missing and ambiguous portal metrics', () => {
  const row = '<p class="stat-label">Active Vacancies</p><p class="stat-value">3.7 L</p>';
  assert.equal(vacancyCount(row), 370000);
  assert.equal(vacancyCount(row + row), null);
  assert.equal(vacancyCount(row.replace('Vacancies', 'Employers')), null);
  assert.equal(vacancyCount(row.replace('3.7 L', '-8')), null);
});
test('manual runs, simulated reports and retries cannot certify the overnight schedule', async () => {
  const slot = Date.parse('2026-12-16T20:47:00Z'),
    now = slot + 120000;
  const base = {
    scheduled: true,
    status: 'verified',
    run: 123,
    started: slot + 60000,
    finished: now,
  };
  assert.equal(latestSlot(slot - 1), slot - 86400000);
  assert.equal(+evidence(base, now).slot, slot);
  for (const x of [
    { manual: true },
    { testRetry: true },
    { simulation: 4 },
    { retry: 'failed' },
    { scheduled: false },
    { status: 'failed' },
    { status: 'missing' },
    { status: 'unconfirmed' },
  ])
    assert.equal(evidence({ ...base, ...x }, now), null);
  const calls = [];
  const db = { backupReceipt: { upsert: (item) => calls.push(item) } };
  await recordBackup(db, { ...base, started: Date.now() - 1000, finished: Date.now() });
  assert.equal(calls.length, 1);
});
