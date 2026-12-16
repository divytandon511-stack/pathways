const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const origin = 'https://pathways-career-studio.onrender.com';
const recipient = 'divytandon511@gmail.com';

async function notify(simulation, reason, id) {
  const secret = process.env.PATHWAYS_MAIL_SECRET;
  const endpoint = process.env.PATHWAYS_MAIL_URL;
  if (
    !secret ||
    secret.length < 40 ||
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint || '')
  )
    return false;
  const at = Date.now();
  const when = new Date(at).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  const subject =
    (simulation ? '[TEST] ' : '') +
    'Pathways | ' +
    (reason === 'health' ? 'Service unavailable' : 'Backup verification endpoint unavailable') +
    ' | ' +
    id;
  const text = [
    simulation
      ? 'Outage simulation only. The monitor skipped Render, the school database and backup jobs. No action is needed.'
      : 'Pathways needs attention.',
    reason === 'health'
      ? 'The health check failed twice. Site availability and database connectivity could not be confirmed.'
      : 'The health check responded, but the monitor could not confirm the overnight report.',
    'Checked ' + when + ' IST. Reference ' + id + '.',
    'This message was sent directly from the Vercel monitor through Google Apps Script.',
    simulation
      ? null
      : 'Check the Render service status and logs, then confirm ' +
        origin +
        '/healthz returns OK. An outage alone does not indicate data loss.',
  ]
    .filter(Boolean)
    .join('\n\n');
  const payload = JSON.stringify({ to: recipient, subject, text, at });
  const signature = createHmac('sha256', secret).update(payload).digest('base64');
  try {
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload, signature }),
      signal: AbortSignal.timeout(20000),
    });
    return r.ok && (await r.json()).ok === true;
  } catch {
    return false;
  }
}

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const token = process.env.CRON_SECRET;
  const a = Buffer.from(req.headers.authorization || ''),
    b = Buffer.from('Bearer ' + token);
  if (!token || a.length !== b.length || !timingSafeEqual(a, b)) return res.status(404).end();
  const probe = req.query.probe === '1';
  const simulation = req.method === 'POST' && req.headers['x-pathways-test'] === 'outage';
  if ((req.method !== 'GET' && !simulation) || (probe && simulation)) return res.status(400).end();
  // The only failure injection is local to this request. No shared state is changed.
  const checkService = simulation
    ? async () => {
        throw Error('Simulated outage');
      }
    : fetch;
  let reason;
  for (let i = 0; i < 2; i++) {
    try {
      reason = 'health';
      const health = await checkService(origin + '/healthz', {
        redirect: 'error',
        signal: AbortSignal.timeout(49000),
      });
      if (!health.ok || (await health.text()).trim() !== 'OK') throw Error();
      reason = 'verification';
      const check = await checkService(
        origin + '/api/internal/overnight' + (probe ? '?probe=1' : ''),
        {
          headers: { Authorization: 'Bearer ' + token },
          redirect: 'error',
          signal: AbortSignal.timeout(22000),
        },
      );
      const status = await check.json();
      const slot = Date.parse(status.slot);
      if (
        typeof status.verified !== 'boolean' ||
        !Number.isFinite(slot) ||
        Date.now() - slot >= 86400000 ||
        slot > Date.now()
      )
        throw Error();
      // A valid missing-receipt response has its own warning from the backup checker.
      const ok = check.ok && (probe || status.verified);
      const report = {
        web: true,
        database: true,
        scheduledCopy: status.verified,
        slot: status.slot,
        probe,
      };
      if (ok) console.log(report);
      else console.error(report);
      return res.status(ok ? 200 : 503).json(report);
    } catch {
      if (i === 0) await new Promise((r) => setTimeout(r, 3000));
    }
  }
  const id = randomBytes(6).toString('hex');
  const acknowledged = probe ? false : await notify(simulation, reason, id);
  const report = { available: false, reason, simulation, probe, id, acknowledged };
  if (simulation && acknowledged) console.log(report);
  else console.error(report);
  return res.status(simulation && acknowledged ? 200 : 503).json(report);
};
