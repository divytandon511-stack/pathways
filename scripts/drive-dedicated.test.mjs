import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {upload} from './drive-dedicated.mjs';
function setup(t,options={}) {
  const dir=mkdtempSync(join(tmpdir(),'pathways-drive-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const data=Buffer.concat([Buffer.from(options.invalid?'none':'PWA2'),Buffer.alloc(512)]);
  const name='pathways-2026-12-16T13-42-29.881Z.pwa';
  writeFileSync(join(dir,name),data);
  const folder='f'.repeat(30),id='i'.repeat(30);
  const env={ARCHIVE_DIR:dir,PATHWAYS_DRIVE_OAUTH:JSON.stringify({folder,client_id:'qa.apps.googleusercontent.com',client_secret:'fake',refresh_token:'fake'})};
  const calls=[];
  async function mock(url,init) {
    calls.push(url);
    if(url==='https://oauth2.googleapis.com/token'){
      assert.equal(init.body.get('grant_type'),'refresh_token');
      return Response.json({access_token:'test',scope:'https://www.googleapis.com/auth/drive.file'},{status:options.revoked?400:200});
    }
    assert.equal(init.headers.Authorization,'Bearer test');
    const details={ownedByMe:true,shared:false,trashed:false};
    if(url.includes('/'+folder+'?'))return Response.json({...details,id:folder,name:'Pathways daily backups',mimeType:'application/vnd.google-apps.folder',shared:!!options.shared});
    if(url.includes('/upload/')){
      assert.ok(init.body.includes(data));
      assert.ok(init.body.includes(folder));
      return Response.json({id});
    }
    if(url.endsWith('?alt=media'))return new Response(options.damaged?Buffer.alloc(data.length):data);
    if(url.includes('/'+id+'?'))return Response.json({...details,id,name,parents:[folder],size:data.length,md5Checksum:options.bad?'bad':createHash('md5').update(data).digest('hex')});
    return Response.json({files:options.existing?[{id}]:[]});
  }
  return {run:(verifyOnly=false)=>upload(env,mock,verifyOnly),calls,name};
}
test('refreshes and verifies a private upload',async t=>{
  const x=setup(t);assert.equal(await x.run(),x.name);assert.equal(x.calls.length,6);
});
test('retry reuses an existing matching copy',async t=>{
  const x=setup(t,{existing:true});await x.run();assert.ok(!x.calls.some(u=>u.includes('/upload/')));
});
for(const [option,count] of [['invalid',0],['shared',2],['revoked',1],['bad',5],['damaged',6]])
  test('rejects '+option,async t=>{
    const x=setup(t,{[option]:true});await assert.rejects(x.run());assert.equal(x.calls.length,count);
  });
test('verification never creates a missing file',async t=>{
  const x=setup(t);
  await assert.rejects(x.run(true),/Drive copy missing/);
  assert.ok(!x.calls.some(u=>u.includes('/upload/')));
});
