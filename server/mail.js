import {createHmac} from 'node:crypto';

export function mailReady() {
  return Boolean(process.env.PATHWAYS_MAIL_SECRET && process.env.PATHWAYS_MAIL_URL);
}

export function actionLink(kind, token) {
  const origin = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:3100';
  return new URL('/#' + kind + '=' + token, origin).href;
}

export async function sendMail(to, subject, text) {
  if (!mailReady()) return false;
  try {
    const endpoint = new URL(process.env.PATHWAYS_MAIL_URL);
    if (endpoint.origin !== 'https://script.google.com' || !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname)) throw Error();
    const payload = JSON.stringify({to, subject, text, at:Date.now()});
    const signature = createHmac('sha256',process.env.PATHWAYS_MAIL_SECRET).update(payload).digest('base64');
    const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({payload,signature}),signal:AbortSignal.timeout(20000)});
    if (response.ok && (await response.json()).ok === true) return true;
  } catch {}
  console.error('Pathways mail delivery was not confirmed.');
  return false;
}
