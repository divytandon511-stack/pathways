import { status } from './permission.js';
import { Prisma } from '@prisma/client';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { TOTP } from 'otpauth';
import { secureTransport, throttle, windowStore } from './security.js';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const key = () => {
  const secret =
    process.env.PATHWAYS_FACTOR_SECRET ||
    process.env.PATHWAYS_MAIL_SECRET ||
    (!secureTransport ? 'local test key' : null);
  if (!secret) throw Error('Factor key unavailable');
  return createHash('sha256')
    .update('pathways/authenticator/v1/' + secret)
    .digest();
};
export function sealFactor(id, secret) {
  const nonce = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(), nonce);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    nonce,
    cipher.update(secret),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
export function openFactor(id, box) {
  const bytes = Buffer.from(box, 'base64'),
    cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString();
}
export function checkCode(secret, code, previous = -1n, now = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const delta = new TOTP({ secret }).validate({ token: code, timestamp: now, window: 1 });
  if (delta === null) return null;
  const counter = BigInt(Math.floor(now / 30000) + delta);
  return counter > previous ? counter : null;
}
export const audit = (tx, user, action, targetId) =>
  tx.auditEvent.create({ data: { actorId: user.id, schoolId: user.schoolId, action, targetId } });
const policy = (tx, accountId, data) =>
  tx.accessPolicy.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
export async function secondFactor(tx, user, code) {
  const state = await tx.accessPolicy.findUnique({ where: { accountId: user.id } });
  if (state?.disabled) return false;
  if (!state?.factor) return true;
  if (typeof code !== 'string' || code.length > 64) return false;
  const recovered = hash(code) === state.recovery;
  const counter = recovered
    ? null
    : checkCode(openFactor(user.id, state.factor), code, state.counter);
  if (!recovered && counter === null) return false;
  await policy(
    tx,
    user.id,
    recovered ? { factor: null, counter: null, recovery: null } : { counter },
  );
  if (recovered) {
    await tx.loginSession.deleteMany({ where: { accountId: user.id } });
    await audit(tx, user, 'Authenticator recovered');
  }
  return true;
}
const safe = { disabled: true, consentAt: true, removalAt: true };
export function controls(app, db, role, verifyPassword) {
  const admin = role('SCHOOL_ADMIN');
  const limit = throttle(6, (req) => req.user.id, 900000, windowStore(db, 'sensitive'));
  app.post('/api/factor', limit, async (req, res) => {
    const { password, secret, code } = req.body || {};
    const { user } = req;
    const account = await db.account.findUnique({ where: { id: user.id } });
    if (!(await verifyPassword(account, password)))
      return res.status(403).json({ error: 'Check your current password.' });
    const recovery = randomBytes(16).toString('hex');
    const ok = await db.$transaction(async (tx) => {
      const [locked] =
        await tx.$queryRaw`SELECT "passwordHash" FROM "Account" WHERE id=${user.id} FOR UPDATE`;
      if (locked?.passwordHash !== account.passwordHash) return false;
      const current = await tx.accessPolicy.findUnique({ where: { accountId: user.id } });
      if (current?.disabled) return false;
      if (secret === null) {
        if (!current?.factor || !(await secondFactor(tx, user, code))) return false;
        await policy(tx, user.id, { factor: null, counter: null, recovery: null });
      } else {
        if (current?.factor || typeof secret !== 'string' || !/^[A-Z2-7]{32}$/.test(secret))
          return false;
        const counter = checkCode(secret, code);
        if (counter === null) return false;
        await policy(tx, user.id, {
          factor: sealFactor(user.id, secret),
          counter,
          recovery: hash(recovery),
        });
      }
      await tx.loginSession.deleteMany({
        where: { accountId: user.id, digest: { not: req.sessionDigest } },
      });
      await audit(tx, user, secret ? 'Authenticator enabled' : 'Authenticator disabled');
      return true;
    });
    if (!ok) return res.status(422).json({ error: 'Check the setup key and use a fresh code.' });
    res.json({ recovery: secret ? recovery : null });
  });
  app.get('/api/controls', async (req, res) => {
    const { id, schoolId, role } = req.user;
    const own = await db.accessPolicy.findUnique({
      where: { accountId: id },
      select: { ...safe, factor: true, feedback: true },
    });
    const info = { ...own, factor: !!own?.factor };
    if (role === 'SCHOOL_ADMIN') {
      info.review = await db.schoolReview.findUnique({ where: { schoolId } });
      info.members = await db.account.findMany({
        where: { schoolId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          studentReview: true,
          policy: { select: safe },
        },
        orderBy: { name: 'asc' },
      });
      info.readiness = schoolReadiness(info.members);
      info.events = await db.auditEvent.findMany({
        where: { schoolId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
    }
    res.json(info);
  });
  app.patch('/api/members/:id', admin, limit, async (req, res) => {
    const { user } = req,
      { disabled, password } = req.body || {};
    if (typeof disabled !== 'boolean' || req.params.id === user.id) return res.sendStatus(422);
    if (!(await verifyPassword(await db.account.findUnique({ where: { id: user.id } }), password)))
      return res.status(403).json({ error: 'Check your current password.' });
    const ok = await db.$transaction(async (tx) => {
      const [target] =
        await tx.$queryRaw`SELECT id FROM "Account" WHERE id=${req.params.id} AND "schoolId"=${user.schoolId} AND role <> 'SCHOOL_ADMIN' FOR UPDATE`;
      if (!target) return false;
      await policy(tx, target.id, { disabled });
      await tx.loginSession.deleteMany({ where: { accountId: target.id } });
      await tx.account.update({
        where: { id: target.id },
        data: { resetDigest: null, resetExpires: null },
      });
      await audit(tx, user, disabled ? 'Access suspended' : 'Access restored', target.id);
      return true;
    });
    res.sendStatus(ok ? 204 : 404);
  });
  app.post('/api/privacy', async (req, res) => {
    const { action } = req.body || {};
    const options = {
      acknowledge: { consentAt: new Date() },
      withdraw: { consentAt: null, feedback: Prisma.DbNull },
      request: { removalAt: new Date() },
      cancel: { removalAt: null },
    };
    if (!Object.hasOwn(options, action)) return res.sendStatus(422);
    await db.$transaction(async (tx) => {
      await policy(tx, req.user.id, options[action]);
      await audit(tx, req.user, 'Privacy · ' + action);
    });
    res.sendStatus(204);
  });
  app.get('/api/export', role('STUDENT'), async (req, res) => {
    const where = { workspaceId: req.workspace };
    const [assessments, saves, progress, bookings, preferences] = await db.$transaction([
      db.assessment.findMany({ where, select: { answers: true, results: true, createdAt: true } }),
      db.saved.findMany({ where, select: { careerId: true } }),
      db.milestone.findMany({ where, select: { careerId: true, step: true } }),
      db.reservation.findMany({
        where: { studentId: req.user.id },
        select: {
          active: true,
          appointment: { select: { starts: true } },
          notes: { select: { text: true, createdAt: true } },
        },
      }),
      db.accessPolicy.findUnique({
        where: { accountId: req.user.id },
        select: { ...safe, feedback: true },
      }),
      audit(db, req.user, 'Personal export'),
    ]);
    res.json({
      name: req.user.name,
      email: req.user.email,
      school: req.user.school.name,
      assessments,
      saves,
      progress,
      bookings,
      preferences,
    });
  });
  app.put('/api/feedback', role('STUDENT'), async (req, res) => {
    const { careerId, helpful } = req.body || {};
    const current = await db.assessment.findFirst({
      where: { workspaceId: req.workspace },
      orderBy: { createdAt: 'desc' },
    });
    if (typeof helpful !== 'boolean' || !current?.results.some((r) => r.id === careerId))
      return res.sendStatus(422);
    const saved = await db.accessPolicy.updateMany({
      where: { accountId: req.user.id, consentAt: { not: null } },
      data: { feedback: { careerId, helpful, assessmentId: current.id } },
    });
    if (!saved.count) return res.status(403).json({ error: 'Allow feedback in Account first.' });
    res.sendStatus(204);
  });
}

// Only aggregate counts are used for the review summary. Existing access stays unchanged.
export function schoolReadiness(members, now = new Date()) {
  const counts = { existing: 0, pending: 0, overdue: 0, withdrawn: 0, dueSoon: 0, removals: 0 };
  for (const m of members) {
    if (m.policy?.removalAt) counts.removals++;
    if (m.role !== 'STUDENT') continue;
    const state = status(m.studentReview, now);
    if (state === 'guardian' || state === 'adult') {
      if (+m.studentReview.reviewDue - Number(now) <= 7 * 86400000) counts.dueSoon++;
    } else counts[state]++;
  }
  return counts;
}
