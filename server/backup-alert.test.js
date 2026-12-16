import test from 'node:test';
import assert from 'node:assert/strict';
import {report} from './backup-alert.js';
import {latestSlot,scheduledRun,outcome,rehearsal,retryReason} from '../scripts/backup-report.mjs';

const started=Date.parse('2026-12-31T20:47:00Z'),now=started+600000;
const evidence={run:49817807262,attempt:1,started,finished:now-60000,status:'verified'};
test('reports roll over in India time and distinguish manual backups',()=>{
  const message=report(evidence,now);
  assert.match(message.subject,/1 Jan 2027.*Scheduled backup verified/);
  assert.match(message.text,/runs\/49817807262/);
  assert.match(message.text,/MD5/);
  assert.match(report({...evidence,manual:true},now).subject,/Manual backup/);
});
test('incomplete or stale evidence cannot produce a success message',()=>{
  assert.equal(report({status:'verified',started},now),undefined);
  assert.equal(report(evidence,now+3*86400000),undefined);
  assert.equal(report({...evidence,finished:started-1},now),undefined);
});
test('daily watchdog does not count manual or previous backups',()=>{
  assert.equal(latestSlot(started+7200000),started);
  assert.equal(latestSlot(started-1),started-86400000);
  const run={created_at:new Date(started).toISOString(),head_branch:'main',event:'schedule'};
  const other=[{...run,event:'workflow_dispatch'},{...run,created_at:new Date(started-1).toISOString()}];
  assert.equal(scheduledRun(other,started),undefined);
  assert.equal(scheduledRun([...other,run],started),run);
});
test('failure and missing reports are distinct from later success',()=>{
  for(const status of ['failed','missing','unconfirmed']){
    const message=report({status,started},now);
    assert.doesNotMatch(message.subject,/verified/);
  }
  assert.equal(outcome(null,[]),'missing');
  assert.equal(outcome({status:'completed',conclusion:'cancelled'},[]),'failed');
  const run={status:'completed',conclusion:'success'};
  const jobs=[{name:'backup',conclusion:'success'},{name:'drive',conclusion:'success',steps:[]}];
  assert.equal(outcome(run,jobs),'unconfirmed');
  jobs[1].steps.push({name:'Upload and verify with dedicated Pathways OAuth',conclusion:'success'});
  assert.equal(outcome(run,jobs),'check');
});
test('simulations are unmistakable and cannot claim a real run or success',()=>{
  const example={started,simulation:12345};
  for(const status of ['failed','missing']){
    const message=report({...example,status},now);
    assert.match(message.subject,/^\[TEST\]/);
    assert.match(message.text,/Simulation only/);
    assert.ok(message.text.includes(report({started,status},now).text.split('\n')[0]));
    assert.equal(report({...example,status,run:123,attempt:1},now),undefined);
  }
  assert.equal(report({...example,...evidence},now),undefined);
});

test('only failed, missing and unverifiable backups request recovery',()=>{
  for(const scenario of ['failed','missing'])
    assert.equal(retryReason(rehearsal(scenario,now)),scenario);
  assert.equal(retryReason('unconfirmed'),'unconfirmed');
  assert.equal(retryReason('verified'),'');
  assert.equal(retryReason(undefined),'');
});
test('retry reports distinguish success, failure and missing proof',()=>{
  const input={...evidence,retry:'missing'};
  assert.match(report(input,now).subject,/Backup retry succeeded/);
  assert.match(report({...input,testRetry:true},now).subject,/^\[TEST\].*missing/);
  assert.match(report({...input,status:'failed'},now).subject,/retry failed/);
  assert.match(report({...input,status:'unconfirmed'},now).subject,/could not be verified/);
  assert.equal(report({...input,retry:'unknown'},now),undefined);
  assert.equal(report({...input,finished:undefined},now),undefined);
});

test('isolated failed retry is clearly labeled and cannot report success',()=>{
  const fixture={...evidence,retry:'failed',status:'failed',testRetry:true,simulatedRetry:true};
  const message=report(fixture,now);
  assert.match(message.subject,/^\[TEST\].*Backup retry failed$/);
  assert.match(message.text,/No backup or upload was attempted/);
  assert.doesNotMatch(message.text,/used a real encrypted snapshot/);
  assert.equal(report({...fixture,testRetry:false},now),undefined);
  assert.equal(report({...fixture,status:'verified'},now),undefined);
});
