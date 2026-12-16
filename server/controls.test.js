import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCode, sealFactor, openFactor } from './controls.js';
import { recommend, exercises } from './catalog.js';
test('RFC 6238 six-digit code, replay, clock drift and account binding', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const box = sealFactor('a', secret);
  assert.equal(openFactor('a', box), secret);
  assert.throws(() => openFactor('b', box));
  assert.equal(checkCode(secret, '287082', -1n, 59000), 1n);
  assert.equal(checkCode(secret, '287082', 1n, 59000), null);
  assert.equal(checkCode(secret, '287082', null, 190000), null);
});
test('explanations add up and respect the scoring bounds', () => {
  const a = { goal: 'programming software', subjects: 'mathscience' };
  for (let i = 0; i < 18; i++) a['i' + i] = 1 + (i % 5);
  for (const q of exercises) a[q.key] = q.correct;
  for (const r of recommend(a)) {
    assert.ok(Math.abs(r.points.reduce((a, b) => a + b) - r.score) < 0.02);
    assert.ok(r.points.every((v, i) => v >= 0 && v <= [65, 15, 5, 15][i]));
  }
});

import { windowStore } from './security.js';
test('limits stacked on the same request identify independent database windows', () => {
  const a = windowStore({}, 'sensitive'),
    b = windowStore({}, 'writes');
  assert.ok(a.prefix);
  assert.notEqual(a.prefix, b.prefix);
});
