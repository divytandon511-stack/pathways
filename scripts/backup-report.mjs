import {execFileSync} from 'node:child_process';
import {appendFileSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {upload} from './drive-dedicated.mjs';

const repo='divytandon511-stack/pathways';
const day=86400000;
const slot=20*3600000+47*60000;
export const latestSlot=now=>Math.floor((now-slot)/day)*day+slot;
const inWindow=(run,start)=>Date.parse(run.created_at)>=start && Date.parse(run.created_at)<start+day;
export function scheduledRun(runs,start){
  return runs.find(r=>r.event==='schedule' && r.head_branch==='main' && inWindow(r,start));
}
export function outcome(run,jobs){
  if(!run || run.status!=='completed')return 'missing';
  if(run.conclusion!=='success')return 'failed';
  const drive=jobs.find(j=>j.name==='drive');
  if(!jobs.some(j=>j.name==='backup' && j.conclusion==='success') ||
     drive?.conclusion!=='success' ||
     !drive.steps?.some(s=>s.name==='Upload and verify with dedicated Pathways OAuth' && s.conclusion==='success'))
    return 'unconfirmed';
  return 'check';
}
function gh(...args){
  return execFileSync('gh',args,{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','pipe'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,GH_TOKEN:process.env.GH_TOKEN,GH_REPO:repo}});
}
const api=path=>JSON.parse(gh('api','repos/'+repo+'/actions/'+path));
function alreadyReported(candidate,start){
  const title=candidate && 'Backup '+candidate.id+' attempt '+candidate.run_attempt;
  const history=api('workflows/backup-report.yml/runs?branch=main&per_page=50').workflow_runs;
  for(const run of history){
    if(String(run.id)===process.env.GITHUB_RUN_ID || !inWindow(run,start))continue;
    const matches=run.event==='workflow_run' && run.display_title===title;
    if(!matches && run.event!=='schedule')continue;
    if(run.status!=='completed' && matches)return true;
    const jobs=api('runs/'+run.id+'/jobs').jobs;
    // A retry that already ran must not be launched again by the next watchdog.
    if(jobs.some(j=>j.name.startsWith('recover / ') && j.conclusion!=='skipped'))return true;
    if(jobs.some(j=>j.steps?.some(s=>s.name==='Email the operator' && s.conclusion==='success')))return true;
  }
  return false;
}
async function verify(run){
  const jobs=run.conclusion==='success'?api('runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs').jobs:[];
  const status=outcome(run,jobs);
  if(status!=='check')return status;
  const artifacts=api('runs/'+run.id+'/artifacts').artifacts;
  // A retry of the Drive job alone reuses the previous successful backup artifact.
  const archive=artifacts.filter(a=>!a.expired && /^pathways-\d+-\d+$/.test(a.name) &&
    a.name.split('-')[1]===String(run.id) && Number(a.name.split('-')[2])<=run.run_attempt)
    .sort((a,b)=>Number(b.name.split('-')[2])-Number(a.name.split('-')[2]))[0];
  if(!archive)return 'unconfirmed';
  const dir=mkdtempSync(join(process.env.RUNNER_TEMP,'verify-'));
  try{
    gh('run','download',String(run.id),'--name',archive.name,'--dir',dir);
    const name=await upload({ARCHIVE_DIR:dir,PATHWAYS_DRIVE_OAUTH:process.env.PATHWAYS_DRIVE_OAUTH},fetch,true);
    console.log('Verified encrypted copy',name,'for run',run.id);
    return 'verified';
  }finally{rmSync(dir,{recursive:true,force:true});}
}
export function retryReason(status){
  return ['missing','failed','unconfirmed'].includes(status)?status:'';
}
export function rehearsal(scenario,now){
  const start=latestSlot(now);
  const fixture={created_at:new Date(start).toISOString(),head_branch:'main',
    event:scenario==='missing'?'workflow_dispatch':'schedule',status:'completed',conclusion:'failure'};
  const reason=outcome(scheduledRun([fixture],start),[]);
  if(reason!==scenario)throw Error('Unexpected simulation result');
  return reason;
}
async function check(){
  const watchdog=process.env.GITHUB_EVENT_NAME==='schedule';
  const now=Date.now();
  const start=latestSlot(now);
  if(process.env.GITHUB_EVENT_NAME==='workflow_dispatch'){
    const reason=rehearsal(process.env.SCENARIO,now);
    appendFileSync(process.env.GITHUB_OUTPUT,'reason='+reason+'\nstarted='+now+'\n');
    return;
  }
  let run,status='unconfirmed';
  try{
    if(watchdog){
      run=scheduledRun(api('workflows/pathways-backup.yml/runs?event=schedule&branch=main&per_page=30').workflow_runs,start);
      if(alreadyReported(run,start)){console.log('Report already handled.');return;}
    }else{
      run=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).workflow_run;
    }
    if(!run || run.status!=='completed')status='missing';
    else if(run.head_branch==='main' && run.path==='.github/workflows/pathways-backup.yml'){
      for(let i=0;i<3;i++){
        try{status=await verify(run);}catch{status='unconfirmed';}
        if(status!=='unconfirmed' || i===2)break;
        await new Promise(resolve=>setTimeout(resolve,15000));
      }
    }
  }catch{console.log('Could not confirm backup status.');}
  const payload={status,scheduled:run?.event==='schedule',run:run?.id,attempt:run?.run_attempt,manual:run?.event==='workflow_dispatch',
    started:Date.parse(run?.created_at)||(watchdog?start:now),finished:Date.parse(run?.updated_at)||undefined};
  console.log('Backup status:',status);
  appendFileSync(process.env.GITHUB_OUTPUT,'payload='+JSON.stringify(payload)+'\nreason='+retryReason(status)+'\nstarted='+now+'\n');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await check();
