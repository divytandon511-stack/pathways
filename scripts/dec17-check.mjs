import {execFileSync} from 'node:child_process';
import {appendFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {upload} from './drive-dedicated.mjs';

const start=Date.parse('2026-12-16T20:47:00Z');
const deadline=Date.parse('2026-12-16T22:47:00Z');
const end=Date.parse('2026-12-17T06:00:00Z');
const dry=process.env.GITHUB_EVENT_NAME==='workflow_dispatch';
const testEmail=dry && process.env.SEND_TEST_EMAIL==='true';
const now=Date.now();
function gh(...args){
  return execFileSync('gh',args,{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','pipe'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,GH_TOKEN:process.env.GH_TOKEN,GH_REPO:'divytandon511-stack/pathways'}});
}
const api=path=>JSON.parse(gh('api','repos/divytandon511-stack/pathways/actions/'+path));
const runs=workflow=>api('workflows/'+workflow+'.yml/runs?event=schedule&branch=main&per_page=30').workflow_runs
  .filter(r=>r.event==='schedule' && Date.parse(r.created_at)>=start && Date.parse(r.created_at)<end);
async function check(){
  if(!dry && (now<start || now>=end)) return;
  let run, status='unconfirmed', finished;
  try {
    if(!dry) {
      const earlier=runs('dec17-check').filter(r=>String(r.id)!==process.env.GITHUB_RUN_ID && r.status==='completed');
      for(const r of earlier){
        const jobs=api('runs/'+r.id+'/jobs').jobs;
        if(jobs.some(j=>j.steps.some(s=>s.name==='Email the operator' && s.conclusion==='success'))) {
          console.log('Already notified.');return;
        }
      }
    }
    const candidate=dry?api('runs/49817807262'):runs('pathways-backup').find(r=>r.run_attempt===1);
    if(!candidate || candidate.status!=='completed') {
      if(now<deadline) {console.log('Waiting for scheduled backup.');return;}
      status='missing';
    } else {
      run=candidate.id;
      const jobs=api('runs/'+run+'/attempts/1/jobs').jobs;
      const drive=jobs.find(j=>j.name==='drive');
      if(candidate.conclusion!=='success' || !jobs.some(j=>j.name==='backup' && j.conclusion==='success') ||
          drive?.conclusion!=='success' || !drive.steps.some(s=>s.name==='Upload and verify with dedicated Pathways OAuth' && s.conclusion==='success')){
        status='failed';
      } else {
        finished=Date.parse(drive.completed_at);
        const dir=mkdtempSync(join(process.env.RUNNER_TEMP,'verify-'));
        try {
          gh('run','download',String(run),'--name','pathways-'+run+'-1','--dir',dir);
          const name=await upload({ARCHIVE_DIR:dir,PATHWAYS_DRIVE_OAUTH:process.env.PATHWAYS_DRIVE_OAUTH},fetch,true);
          console.log('Verified encrypted copy',name,'for run',run);
          status='verified';
        } finally {rmSync(dir,{recursive:true,force:true});}
      }
    }
  } catch {
    console.log('Verification could not complete.');
    if(!dry && now<deadline) return;
  }
  if(dry && status!=='verified') throw Error('Rehearsal failed');
  appendFileSync(process.env.GITHUB_OUTPUT,'payload='+JSON.stringify({status,run,finished,testEmail,dryRun:dry && !testEmail})+'\n');
}
await check();
