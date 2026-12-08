import test from 'node:test';
import assert from 'node:assert/strict';
import {careers,eligibility,valid,rank} from './domain.js';
const a={building:5,design:1,analysis:2,sequence:0,scale:0,pattern:1,grade:'passed',subjects:'mathscience'};
test('validates a complete inventory',()=>{assert.ok(valid(a));assert.ok(!valid({...a,design:6}));assert.ok(!valid({...a,scale:null}))});
test('ranking is stable across catalog order',()=>{assert.equal(rank(a,careers)[0].id,'electronics');assert.deepEqual(rank(a,careers),rank(a,[...careers].reverse()))});
test('subject scenarios distinguish vocational and degree requirements',()=>{for(const c of careers){assert.match(eligibility(c,'before','unknown'),/Future/)}assert.match(eligibility(careers.find(c=>c.id==='electronics'),'passed','unknown'),/needed/);assert.match(eligibility(careers[0],'twelve','unknown'),/matches/)});
