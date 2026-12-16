const { timingSafeEqual } = require('node:crypto');
const origin = 'https://pathways-career-studio.onrender.com';
module.exports = async function (req, res) {
  const token = process.env.CRON_SECRET;
  const a = Buffer.from(req.headers.authorization || ''),
    b = Buffer.from('Bearer ' + token);
  if (!token || a.length !== b.length || !timingSafeEqual(a, b)) return res.status(404).end();
  res.setHeader('Cache-Control', 'no-store');
  const probe = req.query.probe === '1';
  for (let i = 0; i < 2; i++) {
    try {
      const health = await fetch(origin + '/healthz', {
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
      });
      if (!health.ok || (await health.text()).trim() !== 'OK') throw Error();
      const check = await fetch(origin + '/api/internal/overnight' + (probe ? '?probe=1' : ''), {
        headers: { Authorization: 'Bearer ' + token },
        redirect: 'error',
        signal: AbortSignal.timeout(24000),
      });
      const status = await check.json();
      if (typeof status.verified !== 'boolean' || !status.slot) throw Error();
      const slot = Date.parse(status.slot);
      if (!Number.isFinite(slot) || Date.now() - slot >= 86400000 || slot > Date.now())
        throw Error();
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
  console.error('Pathways availability or verification endpoint unavailable');
  return res.status(503).json({ available: false });
};
