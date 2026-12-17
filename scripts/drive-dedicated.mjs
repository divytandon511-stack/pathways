// Cloud-only uploader. The dedicated desktop grant is provisioned once, outside CI.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const scope = 'https://www.googleapis.com/auth/drive.file';
const files = 'https://www.googleapis.com/drive/v3/files';
const validId = id => typeof id === 'string' && /^[\w-]{20,}$/.test(id);

export async function upload(env, request = fetch, verifyOnly = false) {
  const names = readdirSync(env.ARCHIVE_DIR);
  const name = names[0];
  if (names.length !== 1 || !/^pathways-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.pwa$/.test(name))
    throw Error('Expected one dated Pathways backup');
  const data = readFileSync(join(env.ARCHIVE_DIR, name));
  if (data.length < 416 || data.subarray(0,4).toString() !== 'PWA2')
    throw Error('Only encrypted PWA2 archives may be uploaded');
  const checksum = createHash('md5').update(data).digest('hex');
  const {client_id, client_secret, refresh_token, folder} = JSON.parse(env.PATHWAYS_DRIVE_OAUTH);
  if (!validId(folder) || !client_id?.endsWith('.apps.googleusercontent.com') || !client_secret || !refresh_token)
    throw Error('Incomplete Drive configuration');

  const grant = await request('https://oauth2.googleapis.com/token', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(30000),
    body:new URLSearchParams({client_id, client_secret, refresh_token, grant_type:'refresh_token'})
  });
  if (!grant.ok) throw Error('Google rejected token refresh. Check the dedicated client grant.');
  const token = await grant.json();
  if (!token.access_token || (token.scope && token.scope !== scope)) throw Error('Unexpected grant scope');
  async function drive(url, options={}) {
    const result = await request(url, {
      ...options, redirect:'error', signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+token.access_token,...options.headers}
    });
    if (!result.ok) throw Error('Drive operation failed (HTTP '+result.status+')');
    if (url.endsWith('?alt=media')) return Buffer.from(await result.arrayBuffer());
    return result.json();
  }
  async function metadata(id) {
    if (!validId(id)) throw Error('Invalid Drive ID');
    const item = await drive(files+'/'+id+'?fields=id,name,parents,mimeType,trashed,shared,ownedByMe,md5Checksum,size');
    if (item.id!==id || item.trashed || !item.ownedByMe || item.shared!==false)
      throw Error('Expected a private, owned Drive item');
    return item;
  }
  const parent = await metadata(folder);
  if (parent.mimeType!=='application/vnd.google-apps.folder' || parent.name!=='Pathways daily backups')
    throw Error('Unexpected destination');
  const query = new URLSearchParams({q:"'"+folder+"' in parents and trashed=false and name='"+name+"'",
    fields:'nextPageToken,files(id)',pageSize:2});
  const existing = await drive(files+'?'+query);
  if (existing.nextPageToken || existing.files.length>1) throw Error('Duplicate backup names');
  let id = existing.files[0]?.id;
  if (!id && verifyOnly) throw Error('Drive copy missing');
  if (!id) {
    const boundary = randomBytes(24).toString('hex');
    const body = Buffer.concat([
      Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+
        JSON.stringify({name,parents:[folder]})+'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n'),
      data, Buffer.from('\r\n--'+boundary+'--\r\n')
    ]);
    const created = await drive('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {method:'POST',body,headers:{'Content-Type':'multipart/related; boundary='+boundary}});
    id = created.id;
  }
  const copy = await metadata(id);
  if (copy.name!==name || !copy.parents?.includes(folder) || copy.md5Checksum!==checksum || Number(copy.size)!==data.length)
    throw Error('Drive checksum or location mismatch');
  // Download ciphertext only. The private recovery key stays outside Actions.
  const downloaded = await drive(files+'/'+id+'?alt=media');
  if (!data.equals(downloaded)) throw Error('Drive read-back mismatch');
  return name;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { console.log('Dedicated Drive copy verified:',await upload(process.env)); }
  catch (e) {
    console.error(e instanceof SyntaxError || e instanceof TypeError ? 'Drive request or configuration failed' : e.message);
    process.exitCode=1;
  }
}
