import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignals } from './operations.js';
import { schoolReadiness } from './controls.js';
import { recommend, catalog } from './catalog.js';
import { grades, subjects } from './profile.js';
test('only sustained errors or slow requests and unconfirmed mail raise signals, which expire', () => {
  for (const [kind, count] of Object.entries({ mail: 1, errors: 3, slow: 5 })) {
    const state = createSignals();
    for (let i = 0; i < count - 1; i++) state.record(kind, 0);
    assert.equal(state.degraded(20), false);
    state.record(kind, 30);
    assert.equal(state.degraded(31), true);
    assert.equal(state.degraded(3600030), false);
  }
  const sporadic = createSignals();
  for (let i = 0; i < 6; i++) sporadic.record('errors', i * 610000);
  assert.equal(sporadic.degraded(6 * 610000), false);
});
test('review queue distinguishes expiry, pending evidence and upcoming renewals', () => {
  const students = [
    null,
    { decision: 'withdrawn' },
    { decision: 'guardian', reviewDue: new Date(100) },
    { decision: 'adult', reviewDue: new Date(101) },
    { decision: 'pending' },
  ];
  assert.deepEqual(
    schoolReadiness(
      students.map((studentReview) => ({ role: 'STUDENT', studentReview })),
      new Date(100),
    ),
    { existing: 1, withdrawn: 1, overdue: 1, dueSoon: 1, pending: 1, removals: 0 },
  );
});
test('all 126 stage, subject and interest combinations keep every route open and ignore identity fields', () => {
  for (const [grade] of grades)
    for (const [subject] of subjects)
      for (let k = 0; k < 6; k++) {
        const a = { version: 2, subjects: subject, grade, goal: '' };
        for (let i = 0; i < 18; i++) a['i' + i] = i % 6 === k ? 5 : 2;
        for (let i = 0; i < 12; i++) a['q' + i] = i % 3;
        const results = recommend(a);
        assert.deepEqual(
          results,
          recommend({
            ...a,
            name: 'Synthetic',
            schoolId: 'other',
            gender: 'unspecified',
            income: 1,
          }),
        );
        assert.deepEqual(new Set(results.map((r) => r.id)), new Set(catalog.map((c) => c.id)));
        assert.ok(
          results.every((r) => r.score >= 0 && r.score <= 100 && r.points.every(Number.isFinite)),
        );
      }
});
