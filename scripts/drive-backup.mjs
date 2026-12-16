// Upload only a completed encrypted artifact. Never write to Drive root or replace a file.
import { readFileSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const folder = process.env.DRIVE_FOLDER_ID;
const dir = process.env.ARCHIVE_DIR;
const names = readdirSync(dir);
if (!/^[\w-]{20,}$/.test(folder || '') || names.length !== 1 ||
    !/^pathways-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.pwa$/.test(names[0]))
  throw Error('Unexpected backup destination or archive name');
const name = names[0];
const file = join(dir, name);
const bytes = readFileSync(file);
if (bytes.length < 416 || bytes.subarray(0,4).toString() !== 'PWA2')
  throw Error('Expected encrypted PWA2 archive');
const md5 = createHash('md5').update(bytes).digest('hex');
const config = join(process.env.RUNNER_TEMP, 'pathways-upload.conf');
const remote = 'pathways:';
function rclone(...args) {
  try {
    return execFileSync('rclone', ['--config',config,'--drive-root-folder-id',folder,
      '--retries','3','--low-level-retries','5',...args], {
      env: { PATH:process.env.PATH, HOME:process.env.HOME }, stdio:['ignore','pipe','pipe'],
      encoding:'utf8',timeout:120000
    });
  } catch { throw Error('Drive operation failed. Check authorization and folder access.'); }
}
async function metadata(id) {
  if(!/^[\w-]{20,}$/.test(id))throw Error('Invalid file ID');
  const token = JSON.parse(readFileSync(config,'utf8').match(/^token = (.+)$/m)[1]).access_token;
  const response = await fetch('https://www.googleapis.com/drive/v3/files/'+id+
    '?fields=id,name,parents,mimeType,trashed,shared,ownedByMe,md5Checksum,size',{
      headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)
    });
  if(!response.ok) throw Error('Drive metadata unavailable: '+response.status);
  const info=await response.json();
  if(info.trashed || !info.ownedByMe || info.shared!==false)
    throw Error('Expected a private, owned Drive item');
  return info;
}
try {
  const token = JSON.parse(process.env.PATHWAYS_DRIVE_TOKEN);
  if (!token.refresh_token) throw Error();
  writeFileSync(config,'[pathways]\ntype = drive\nscope = drive.file\ntoken = '+JSON.stringify(token)+'\n',
    {flag:'wx',mode:0o600});
} catch { throw Error('Drive authorization is missing or invalid'); }
try {
  // Listing triggers token refresh if needed. Scope is restricted to app files.
  rclone('lsjson',remote,'--max-depth','1','--include',name);
  const dest=await metadata(folder);
  if(dest.mimeType!=='application/vnd.google-apps.folder' || dest.name!=='Daily archives')
    throw Error('Unexpected Drive folder');
  rclone('copyto',file,remote+name,'--immutable','--checksum');
  const uploaded=JSON.parse(rclone('lsjson',remote+name,'--stat'));
  const info=await metadata(uploaded.ID);
  if(info.name!==name || !info.parents?.includes(folder) || info.md5Checksum!==md5 ||
    Number(info.size)!==bytes.length) throw Error('Drive copy verification failed');
  console.log('Private Drive copy verified by checksum and size:',name);
} finally {
  unlinkSync(config);
}
