import {recordBackup} from './overnight.js';
import {createHash,timingSafeEqual} from 'node:crypto';
import {mailReady,sendMail} from './mail.js';

const digest=Buffer.from('c9ffa0ee6954250b5f094183731aa9225809a9b85ea68be24525d8642636de2f','hex');
const repo='https://github.com/divytandon511-stack/pathways/actions/';
const folder='https://drive.google.com/drive/folders/1L08K3Z5-hHGz9oFNpRHdbe1JjHBCwhhw';
const format=(date,withTime=true)=>new Date(date).toLocaleString('en-IN',{
  timeZone:'Asia/Kolkata',dateStyle:'medium',...(withTime?{timeStyle:'short'}:{})
})+(withTime?' IST':'');

export function report({status,run,attempt,started,finished,manual,simulation,retry,testRetry,simulatedRetry},now){
  if(!Number.isFinite(started)||started>now+60000||started<now-2*86400000)return;
  if(run!==undefined && (!Number.isSafeInteger(run)||run<1||!Number.isSafeInteger(attempt)||attempt<1))return;
  const labels={verified:'verified',failed:'failed',missing:'overdue',unconfirmed:'verification failed'};
  if(!Object.hasOwn(labels,status))return;
  if(status==='verified' && (!run||!Number.isFinite(finished)||finished<started||finished>now+60000))return;
  const details={
    verified:'The encrypted file in private Google Drive matches the GitHub backup by name, size and MD5 checksum.',
    failed:'The GitHub backup or Drive upload did not succeed. Check the run before relying on this copy.',
    missing:'No completed scheduled backup was found. Check whether the run is delayed or did not start.',
    unconfirmed:'The checker could not verify the backup against Google Drive. Treat this copy as unconfirmed.'
  };
  if(retry!==undefined){
    const causes={missing:'No scheduled backup had completed by the check time.',
      failed:'The original backup or upload failed.',unconfirmed:'The original Drive copy could not be confirmed.'};
    if(!Object.hasOwn(causes,retry)||!run||simulation!==undefined||status==='missing')return;
    const result={verified:'succeeded',failed:'failed',unconfirmed:'could not be verified'}[status];
    const isTest=testRetry===true;
    if(simulatedRetry===true && (!isTest || status!=='failed'))return;
    return {
      subject:(isTest?'[TEST] ':'')+'Pathways | '+format(started,false)+' | Backup retry '+result+(isTest && !simulatedRetry?' ('+retry+')':''),
      text:[
        simulatedRetry?'Test only. Both failures were simulated. No backup or upload was attempted. No action is required.':
        isTest?'Recovery test. The original problem was simulated. The retry used a real encrypted snapshot.':null,
        'Reason: '+causes[retry],
        'Retry result: '+result+'. '+details[status],
        status==='verified'?'Verified: '+format(finished):'The automatic retry limit was reached. Review the linked run.',
        repo+'runs/'+run,folder
      ].filter(Boolean).join('\n\n')
    };
  }
  if(simulation!==undefined){
    if(!Number.isSafeInteger(simulation)||simulation<1||run!==undefined||manual||
       !['failed','missing'].includes(status))return;
    const scenario=status==='failed'?'Failed':'Missed';
    return {
      subject:'[TEST] Pathways | '+scenario+' backup notification',
      text:[
        'Simulation only. No action is needed. This test did not change the real backup schedule or school records.',
        'Example alert: '+details[status],
        'Tested: '+format(now),repo+'runs/'+simulation
      ].join('\n\n')
    };
  }
  const label=manual?'Manual':'Scheduled';
  return {
    subject:'Pathways | '+format(started,false)+' | '+label+' backup '+labels[status],
    text:[details[status],label+' backup: '+format(started),
      status==='verified'?'Completed: '+format(finished):null,'Checked: '+format(now),
      run?repo+'runs/'+run:repo+'workflows/pathways-backup.yml',folder].filter(Boolean).join('\n\n')
  };
}
export function backupAlert(app,db){
  const delivered=new Map(),sending=new Set();
  app.post('/api/internal/backup-report',async(req,res)=>{
    const key=req.get('Authorization')||'';
    if(!/^Bearer [a-f0-9]{64}$/.test(key) ||
       !timingSafeEqual(createHash('sha256').update(key.slice(7)).digest(),digest))return res.sendStatus(404);
    const now=Date.now(), body=req.body||{};
    const message=report(body,now);
    if(!message)return res.sendStatus(400);
    await recordBackup(db,body);
    if(!mailReady())return res.sendStatus(503);
    for(const [id,expiry] of delivered)if(expiry<=now)delivered.delete(id);
    const id=body.retry?'retry-'+body.run+'-'+body.attempt :
      body.simulation ? 'test-'+body.simulation+'-'+body.status :
      body.run && body.status!=='missing'?body.run+'-'+body.attempt:'watch-'+body.started;
    if(delivered.has(id))return res.sendStatus(204);
    if(sending.has(id))return res.sendStatus(503);
    sending.add(id);
    try{
      const sent=await sendMail('divytandon511@gmail.com',message.subject,message.text);
      if(sent)delivered.set(id,now+2*86400000);
      res.sendStatus(sent?204:503);
    }finally{sending.delete(id);}
  });
}
