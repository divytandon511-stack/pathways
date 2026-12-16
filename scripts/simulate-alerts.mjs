// Pure fixtures. No database, Drive credentials or real backup runs.
import {latestSlot,scheduledRun,outcome} from './backup-report.mjs';
import assert from 'node:assert/strict';
import {appendFileSync} from 'node:fs';
const simulation=Number(process.env.GITHUB_RUN_ID);
assert(Number.isSafeInteger(simulation) && simulation>0);
const started=latestSlot(Date.now());
const scheduled={head_branch:'main',event:'schedule',created_at:new Date(started).toISOString()};
const failed=scheduledRun([{...scheduled,status:'completed',conclusion:'failure'}],started);
const missing=scheduledRun([
  {...scheduled,event:'workflow_dispatch',status:'completed',conclusion:'success'},
  {...scheduled,created_at:new Date(started-86400000).toISOString(),status:'completed',conclusion:'success'}
],started);
assert.equal(missing,undefined);
for(const [expected,candidate] of [['failed',failed],['missing',missing]]){
  const status=outcome(candidate,[]);
  assert.equal(status,expected);
  appendFileSync(process.env.GITHUB_OUTPUT,expected+'='+JSON.stringify({simulation,status,started})+'\n');
}
