import test from 'node:test';
import assert from 'node:assert/strict';
import {report} from './backup-alert.js';
const now=Date.parse('2026-12-16T20:55:00Z');
test('backup notification uses India time and fixed links',()=>{
  const message=report({status:'verified',run:49817807262,finished:now-60000},now);
  assert.match(message.text,/17 Dec 2026/);
  assert.match(message.text,/runs\/49817807262/);
  assert.match(message.text,/MD5/);
});
test('incomplete evidence cannot produce a success message',()=>{
  assert.equal(report({status:'verified'},now),undefined);
  for(const status of ['failed','missing','unconfirmed'])
    assert.match(report({status},now).subject,/needs attention/);
});
test('manual email is labeled and cannot stand in for the scheduled report',()=>{
  const test={testEmail:true,status:'verified',run:49817807262,finished:Date.parse('2026-12-16T14:19:00Z')};
  const before=Date.parse('2026-12-16T14:31:00Z');
  assert.match(report(test,before).subject,/^\[TEST\]/);
  assert.match(report(test,before).text,/still pending/);
  assert.equal(report({...test,status:'failed'},before),undefined);
  assert.equal(report(test,now),undefined);
  assert.equal(report({...test,testEmail:false},now),undefined);
});
