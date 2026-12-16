import test from 'node:test';
import assert from 'node:assert/strict';
import { careers, eligibility, valid, rank } from './domain.js';
const a = {
  building: 5,
  design: 1,
  analysis: 2,
  sequence: 0,
  scale: 0,
  pattern: 1,
  grade: 'passed',
  subjects: 'mathscience',
};
test('validates a complete inventory', () => {
  assert.ok(valid(a));
  assert.ok(!valid({ ...a, design: 6 }));
  assert.ok(!valid({ ...a, scale: null }));
});
test('ranking is stable across catalog order', () => {
  assert.equal(rank(a, careers)[0].id, 'electronics');
  assert.deepEqual(rank(a, careers), rank(a, [...careers].reverse()));
});
test('subject scenarios distinguish vocational and degree requirements', () => {
  for (const c of careers) {
    assert.match(eligibility(c, 'before', 'unknown'), /Future/);
  }
  assert.match(
    eligibility(
      careers.find((c) => c.id === 'electronics'),
      'passed',
      'unknown',
    ),
    /needed/,
  );
  assert.match(eligibility(careers[0], 'twelve', 'unknown'), /matches/);
});

import { catalog, exercises, validProfile, recommend, occupations } from './catalog.js';
import { interests } from './profile.js';
const answers = { version: 2, grade: 'passed', subjects: 'unknown', goal: '' };
interests.forEach((_, i) => (answers['i' + i] = 3));
exercises.forEach((t) => (answers[t.key] = t.correct));
test('all 60 pathways have occupation evidence and six milestones', () => {
  assert.equal(new Set(catalog.map((c) => c.id)).size, 60);
  for (const c of catalog) {
    assert.ok(occupations[c.id]);
    assert.equal(c.steps.length, 6);
    assert.ok(c.steps.every(Boolean));
  }
});
test('expanded assessment requires every rating and exercise', () => {
  assert.ok(validProfile(answers));
  assert.ok(!validProfile({ ...answers, i15: 0 }));
  assert.ok(!validProfile({ ...answers, q11: 3 }));
  assert.ok(!validProfile({ ...answers, goal: 'a'.repeat(301) }));
});
test('task language changes results with identical ratings', () => {
  const first = (goal) => recommend({ ...answers, goal })[0].id;
  assert.equal(first('wildlife habitats zoology'), 'wildlife');
  assert.equal(first('bread baking dough'), 'baking');
  assert.equal(first('software programming applications'), 'software');
  assert.equal(recommend(answers).length, 60);
});
