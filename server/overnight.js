import { createHash, timingSafeEqual } from 'node:crypto';
import { sendMail } from './mail.js';
const expected = Buffer.from(
  '2959d3db3065f27ad3fe051a677dee0b41b7f881137512bfcb75bba07ba4d3ab',
  'hex',
);
const day = 86400000,
  offset = 20 * 3600000 + 47 * 60000;
export const latestSlot = (now) => Math.floor((now - offset) / day) * day + offset;
export function evidence(body, now) {
  if (
    body.status !== 'verified' ||
    body.manual ||
    body.testRetry ||
    body.simulation ||
    body.retry ||
    body.scheduled !== true ||
    !Number.isSafeInteger(body.run) ||
    !Number.isFinite(body.started) ||
    body.finished < body.started ||
    !Number.isFinite(body.finished) ||
    body.finished > now + 60000 ||
    body.started > now ||
    body.started < now - day
  )
    return null;
  return {
    slot: new Date(latestSlot(body.started)),
    run: String(body.run),
    verifiedAt: new Date(now),
  };
}
export async function recordBackup(db, body) {
  const data = evidence(body, Date.now());
  if (data)
    await db.backupReceipt.upsert({ where: { slot: data.slot }, create: data, update: data });
}
export function monitor(app, db) {
  app.get('/api/internal/overnight', async (req, res) => {
    const key = req.get('Authorization') || '';
    if (!timingSafeEqual(expected, createHash('sha256').update(key).digest()))
      return res.sendStatus(404);
    const now = Date.now(),
      slot = new Date(latestSlot(now));
    const receipt = await db.backupReceipt.findUnique({ where: { slot } });
    if (receipt) return res.json({ verified: true, slot });
    if (now - Number(slot) < 3 * 3600000 || req.query.probe === '1')
      return res.json({ verified: false, slot });
    // Serialize only the independent warning. This operation never initiates a backup.
    const keyName = 'monitor-' + slot.toISOString();
    const claim = await db.requestWindow.createMany({
      data: [{ key: keyName, hits: 1, expires: new Date(+slot + day) }],
      skipDuplicates: true,
    });
    if (claim.count) {
      const sent = await sendMail(
        'divytandon511@gmail.com',
        'Pathways | Scheduled backup evidence missing',
        'The independent daily check did not find a verified scheduled run for ' +
          slot.toISOString() +
          '. Check GitHub Actions and Drive. Manual copies and recoveries are tracked separately.',
      );
      if (!sent) {
        await db.requestWindow.deleteMany({ where: { key: keyName } });
        return res.sendStatus(503);
      }
    }
    return res.status(503).json({ verified: false, slot });
  });
}
