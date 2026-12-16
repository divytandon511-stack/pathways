// One-time setup from a trusted Mac. Never send the JSON or grant to chat or logs.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {randomBytes, createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';

const scope='https://www.googleapis.com/auth/drive.file';
const owner='divytandon511@gmail.com';
const repo='divytandon511-stack/pathways';
const api='https://www.googleapis.com/drive/v3/';
const grantURL='https://oauth2.googleapis.com/token';
const random=()=>randomBytes(32).toString('base64url');
async function main(){
  const {client_id,client_secret}=JSON.parse(readFileSync(process.argv[2],'utf8')).installed;
  if(!client_id.endsWith('.apps.googleusercontent.com') || !client_secret)throw Error();
  const state=random(), verifier=random();
  const server=createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const redirect_uri='http://127.0.0.1:'+server.address().port+'/';
  const params=new URLSearchParams({client_id,redirect_uri,state,scope,login_hint:owner,
    access_type:'offline',prompt:'consent',response_type:'code',code_challenge_method:'S256',
    code_challenge:createHash('sha256').update(verifier).digest('base64url')});
  let code;
  try {
    code=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error()),600000);
      server.on('request',(req,res)=>{
        const url=new URL(req.url,redirect_uri);
        res.setHeader('Cache-Control','no-store');
        res.setHeader('Referrer-Policy','no-referrer');
        if(url.pathname!=='/' || url.searchParams.get('state')!==state){
          res.writeHead(400);res.end('Unexpected callback');return;
        }
        clearTimeout(timeout);
        res.end('Pathways received the Google response. Close this tab and return to Codex.');
        resolve(url.searchParams.get('code'));
      });
      execFileSync('open',['https://accounts.google.com/o/oauth2/v2/auth?'+params],{stdio:'ignore'});
    });
  } finally { server.close(); }
  if(!code)throw Error();
  async function grant(fields){
    const response=await fetch(grantURL,{method:'POST',redirect:'error',
      body:new URLSearchParams({client_id,client_secret,...fields})});
    if(!response.ok)throw Error();
    const token=await response.json();
    if(token.scope && token.scope!==scope)throw Error();
    return token;
  }
  const initial=await grant({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri});
  if(!initial.refresh_token || initial.refresh_token_expires_in) {
    console.error('Missing or time-limited grant. Check Google publishing status.');
    throw Error();
  }
  const refresh_token=initial.refresh_token;
  const {access_token}=await grant({grant_type:'refresh_token',refresh_token});
  const headers={Authorization:'Bearer '+access_token,'Content-Type':'application/json'};
  async function drive(path,opts={}){
    const res=await fetch(api+path,{headers,redirect:'error',...opts});
    if(!res.ok)throw Error();
    return res.json();
  }
  if((await drive('about?fields=user(emailAddress)')).user?.emailAddress!==owner)throw Error();
  const name='Pathways daily backups';
  const mimeType='application/vnd.google-apps.folder';
  const q=new URLSearchParams({q:"name='"+name+"' and trashed=false and mimeType='"+mimeType+"'",fields:'files(id),nextPageToken'});
  const matches=await drive('files?'+q);
  if(matches.files.length>1 || matches.nextPageToken)throw Error();
  const folder=matches.files[0]?.id || (await drive('files?fields=id',{method:'POST',body:JSON.stringify({name,mimeType})})).id;
  const item=await drive('files/'+folder+'?fields=ownedByMe,shared,trashed');
  if(!item.ownedByMe || item.shared!==false || item.trashed)throw Error();
  execFileSync('gh',['secret','set','PATHWAYS_DRIVE_OAUTH','--repo',repo],{
    input:JSON.stringify({client_id,client_secret,refresh_token,folder}),stdio:['pipe','ignore','ignore']});
  console.log('Dedicated refresh verified and stored in GitHub. Folder ID:',folder);
}
main().catch(()=>{console.error('Setup incomplete. Check desktop JSON, Drive API access, consent and GitHub access.');process.exitCode=1});
