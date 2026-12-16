// node --env-file=.local/.env.cloud scripts/backup-drill.mjs [existing-backup.pwa]
// Only pg_dump and fixed SELECT statements use the remote connection.
import {spawnSync} from 'node:child_process';
import {privateDecrypt,publicEncrypt,scryptSync,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,statSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
process.umask(0o077);
const bin=process.env.PG_BIN || '/Library/PostgreSQL/18/bin';
const local={PATH:bin+':/usr/bin:/bin',LANG:'C',HOME:homedir(),PGCONNECT_TIMEOUT:'15'};
function run(name,args,env=local,input){
  const r=spawnSync(join(bin,name),args,{env,input,maxBuffer:128*1024*1024,timeout:180000});
  // Never print raw connection diagnostics or row contents.
  if(r.status!==0)throw Error(name+' failed ('+r.status+')');
  return r.stdout;
}
function query(env,sql){
  return run('psql',['-XAtqw','-v','ON_ERROR_STOP=1','-c',sql],env).toString().trim();
}
const tables=['Account','Appointment','Assessment','Career','Invitation','LoginSession','MeetingNote','Milestone','Note','Reservation','Saved','School','Slot','Workspace','_prisma_migrations'];
function manifestFor(tables){return `WITH checks AS (${tables.map(t=>`SELECT '${t}' AS tab,count(*) AS n,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') AS h FROM public."${t}" r) rows`).join(' UNION ALL ')})
 SELECT json_build_object('data',(SELECT json_object_agg(tab,json_build_array(n,fingerprint)) FROM checks),
 'tables',(SELECT count(*) FROM pg_tables WHERE schemaname='public'),
 'indexes',(SELECT json_agg(indexname ORDER BY indexname COLLATE "C") FROM pg_indexes WHERE schemaname='public'),
 'constraints',(SELECT json_agg(conname ORDER BY conname COLLATE "C") FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype IN ('p','f','u','c')),
 'school',(SELECT json_build_array(count(distinct a.id),count(distinct r.id) FILTER (WHERE r.active),count(distinct n.id),count(distinct x.id))
 FROM "School" s JOIN "Account" a ON a."schoolId"=s.id LEFT JOIN "Reservation" r ON r."studentId"=a.id
 LEFT JOIN "MeetingNote" n ON n."reservationId"=r.id LEFT JOIN "Assessment" x ON x."workspaceId"=a."workspaceId"
 WHERE s.name='Sheth Vidya Mandir English High School'))`;
}
function inspect(env){
  const expanded=query(env,`SELECT to_regclass('public."AccessPolicy"') IS NOT NULL`)==='t';
  const included=expanded?[...tables,'AccessPolicy','SchoolReview','AuditEvent']:tables;
  if(query(env,`SELECT to_regclass('public."StudentReview"') IS NOT NULL`)==='t')included.push('StudentReview','GuidanceReview','BackupReceipt');
  const manifest=manifestFor(included);
  const result=JSON.parse(query(env,manifest));
  assert(result.tables===included.length+(expanded?1:0));
  return result;
}
const dir=process.env.ARCHIVE_DIR || join(homedir(),'Pathways-Backups');
const keys=join(homedir(),'.config','pathways-backup');
const archive=process.argv[2]||join(dir,'pathways-'+new Date().toISOString().replaceAll(':','-')+'.pwa');
const pub=new URL('./backup-public.txt',import.meta.url);
function seal(dump,expected){
  mkdirSync(dir,{recursive:true});
  const iv=randomBytes(12),key=randomBytes(32);
  const wrapped=publicEncrypt({key:readFileSync(pub),oaepHash:'sha256'},key);
  assert(wrapped.length===384);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  const packet=Buffer.concat([Buffer.from('PWA2'),wrapped,iv,cipher.update(JSON.stringify(expected)+'\n'),cipher.update(dump),cipher.final(),cipher.getAuthTag()]);
  writeFileSync(archive,packet,{flag:'wx',mode:0o600});
  console.log('Encrypted archive',archive,statSync(archive).size,'bytes');
}
function recoveryKey(){
  if(!process.env.RECOVERY_FILE)return readFileSync(join(keys,'daily-private.pem'));
  const data=readFileSync(process.env.RECOVERY_FILE);
  assert(data.subarray(0,4).toString()==='PWK1');
  const key=scryptSync(readFileSync(0,'utf8').trim(),data.subarray(4,20),32,{N:131072,r:8,p:1,maxmem:256*1024*1024});
  const dec=createDecipheriv('aes-256-gcm',key,data.subarray(20,32));
  dec.setAuthTag(data.subarray(-16));
  return Buffer.concat([dec.update(data.subarray(32,-16)),dec.final()]);
}
function open(){
  const p=readFileSync(archive);
  const version=p.subarray(0,4).toString();
  assert(['PWA1','PWA2'].includes(version));
  const offset=version==='PWA1'?20:388;
  const key=version==='PWA1'?readFileSync(join(keys,p.subarray(4,20).toString('hex')+'.key')):
    privateDecrypt({key:recoveryKey(),oaepHash:'sha256'},p.subarray(4,offset));
  const decipher=createDecipheriv('aes-256-gcm',key,p.subarray(offset,offset+12));
  decipher.setAuthTag(p.subarray(-16));
  const plain=Buffer.concat([decipher.update(p.subarray(offset+12,-16)),decipher.final()]);
  const split=plain.indexOf(10);
  return {expected:JSON.parse(plain.subarray(0,split)),dump:plain.subarray(split+1)};
}
function connection(){
  const u=new URL(process.env.DATABASE_URL);
  assert(u.hostname.endsWith('.neon.tech'));
  const remote={...local,PGHOST:u.hostname.replace('-pooler.','.'),PGPORT:'5432',PGUSER:decodeURIComponent(u.username),
    PGPASSWORD:decodeURIComponent(u.password),PGDATABASE:u.pathname.slice(1),PGSSLMODE:'verify-full',PGSSLROOTCERT:'system',
    PGCHANNELBINDING:'require',PGOPTIONS:'-c default_transaction_read_only=on -c timezone=UTC'};
  assert(query(remote,'SHOW transaction_read_only')==='on');
  return remote;
}
let remote;
if(!process.argv[2]){
  remote=connection();
  const before=inspect(remote);
  const dump=run('pg_dump',['-w','-Fc','--no-owner','--no-acl','--exclude-table-data=public."RequestWindow"'],remote);
  const after=inspect(remote);
  if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Database changed during snapshot. Retry at a quieter time.');
  seal(dump,before);
  if(process.env.BACKUP_ONLY==='1')process.exit(0);
}
const {expected,dump}=open();
const scratch=mkdtempSync('/tmp/pathways-drill-');
const data=join(scratch,'pg');
const target={...local,PGHOST:scratch,PGPORT:'55487',PGUSER:'drill',PGDATABASE:'postgres',PGTZ:'UTC'};
let started=false;
try{
  run('initdb',['-D',data,'-U','drill','--auth-local=trust','--auth-host=reject','--locale=C','--encoding=UTF8']);
  run('pg_ctl',['-D',data,'-l',join(scratch,'pg.log'),'-o',"-c listen_addresses='' -k "+scratch+" -p 55487",'-w','start']);
  started=true;
  assert(query(target,'SHOW data_directory')===data || query(target,'SHOW data_directory')==='/private'+data);
  // Strip only Neon-specific attribute metadata from the local replay.
  const sql=run('pg_restore',['--no-owner','--no-acl','-f','-'],local,dump).toString();
  const portable=sql.replace(/^ALTER TABLE ONLY public\."?\w+"? ALTER COLUMN "?\w+"? SET \(pg_attver=\d+\);$/gm,'');
  run('psql',['-Xqw','-1','-v','ON_ERROR_STOP=1','-f','-'],target,portable);
  const actual=inspect(target);
  for (const t of tables) if(JSON.stringify(actual.data[t])!==JSON.stringify(expected.data[t]))throw Error('Mismatch in '+t);
  assert.deepEqual(actual,expected);
  console.log('Matched',actual.tables,'tables,',actual.indexes.length,'indexes,',actual.constraints.length,'constraints. School members, active bookings, notes, assessments:',actual.school);
}finally{
  if(started)run('pg_ctl',['-D',data,'-m','fast','-w','stop']);
  rmSync(scratch,{recursive:true,force:true});
  console.log('Removed isolated restore cluster.');
}
if(process.env.CHECK_LIVE==='yes' && !remote){
  remote=connection();
}
if(remote){
  assert.deepEqual(inspect(remote),expected);
  console.log('Live data unchanged.');
}
