import { createHash, timingSafeEqual } from 'node:crypto';
import { mailReady, sendMail } from './mail.js';

const digest = Buffer.from('a1ca59051010fed3f1a156b8eefef043ea681fc7ede872f79914badfdc1f8611', 'hex');
const start = Date.parse('2026-12-16T20:47:00Z');
const end = Date.parse('2026-12-17T06:00:00Z');
const repo = 'https://github.com/divytandon511-stack/pathways/actions/';
const folder = 'https://drive.google.com/drive/folders/1L08K3Z5-hHGz9oFNpRHdbe1JjHBCwhhw';

export function report({status, run, finished, testEmail}, now) {
  if (!['verified','failed','missing','unconfirmed'].includes(status)) return;
  if (run && !/^\d{8,18}$/.test(String(run))) return;
  const time = date => new Date(date).toLocaleString('en-IN', {timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';
  if (testEmail===true) {
    if (now>=start || status!=='verified' || run!==49817807262 ||
        !Number.isFinite(finished) || finished>now) return;
    return {
      subject:'[TEST] Pathways backup report | Google Drive copy verified',
      text:[
        'This is a delivery test for Pathways Backups. The scheduled 17 December check is still pending.',
        'The earlier backup completed at '+time(finished)+'. Its encrypted Google Drive copy matches the GitHub archive by filename, size and MD5 checksum.',
        'Rechecked at '+time(now),repo+'runs/'+run,folder
      ].join('\n\n')
    };
  }
  const details = {
    failed:'The scheduled GitHub backup or its Drive upload failed. Check the run details.',
    missing:'No completed scheduled backup was found by the verification deadline.',
    unconfirmed:'The checker could not confirm the scheduled archive against Google Drive. Check the run and folder.'
  };
  if (status==='verified') {
    if (!run || !Number.isFinite(finished) || finished<start || finished>now+60000) return;
    details.verified='The automatic backup completed at '+time(finished)+'. The encrypted file in private Google Drive matches the GitHub archive in name, size and MD5 checksum.';
  }
  return {
    subject:'Pathways | 17 Dec 2026 backup '+(status==='verified'?'verified':'needs attention'),
    text:[details[status],'Checked at '+time(now),run?repo+'runs/'+run:repo+'workflows/pathways-backup.yml',folder].join('\n\n')
  };
}

export function backupAlert(app) {
  const sending=new Set(), delivered=new Set();
  app.post('/api/internal/backup-dec17', async (req,res)=>{
    const now=Date.now();
    const key=req.get('Authorization') || '';
    if (now>=end || !/^Bearer [a-f0-9]{64}$/.test(key) ||
        !timingSafeEqual(createHash('sha256').update(key.slice(7)).digest(),digest)) return res.sendStatus(404);
    if (!mailReady()) return res.sendStatus(503);
    if (req.body?.dryRun===true) return res.sendStatus(204);
    const kind=req.body?.testEmail===true?'test':'scheduled';
    if ((kind==='scheduled' && now<start) || sending.has(kind)) return res.sendStatus(409);
    if (delivered.has(kind)) return res.sendStatus(204);
    const message=report(req.body||{},now);
    if (!message) return res.sendStatus(400);
    sending.add(kind);
    try {
      const sent=await sendMail('divytandon511@gmail.com',message.subject,message.text);
      if (sent) delivered.add(kind);
      res.sendStatus(sent?204:503);
    } finally { sending.delete(kind); }
  });
}
