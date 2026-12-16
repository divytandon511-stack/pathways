import { reviews } from './reviews.js';
import { controls, secondFactor, audit } from './controls.js';
import { accountLimits, windowStore, secureTransport, throttle } from './security.js';
import { actionLink, mailReady, sendMail, schoolCode, validSchoolCode } from './mail.js';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';

const derive = promisify(scrypt);
const digest = (token) => createHash('sha256').update(token).digest('hex');
const day = 86_400_000;
const cookieName = 'pathways_session';
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/', secure: secureTransport };
const publicFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  schoolId: true,
  workspaceId: true,
  school: { select: { name: true } },
};
const normalize = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const validEmail = (email) =>
  email.length <= 254 &&
  /^[a-z0-9_+%-]+(?:[.][a-z0-9_+%-]+)*@[a-z0-9-]+(?:[.][a-z0-9-]+)+$/.test(email);
const hash = async (password, salt) =>
  (await derive(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString(
    'hex',
  );
export const role =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ error: 'Your account does not have access to this action.' });

async function verifyPassword(account, password) {
  if (typeof password !== 'string' || password.length > 256) return false;
  const [salt, expected] = (account?.passwordHash || '0'.repeat(32) + ':' + '0'.repeat(128)).split(
    ':',
  );
  return timingSafeEqual(
    Buffer.from(await hash(password, salt), 'hex'),
    Buffer.from(expected, 'hex'),
  );
}
export function accounts(app, db) {
  const limiter = rateLimit({
    store: windowStore(db, 'auth'),
    // Preserve per-address throttles and count challenges, failed attempts and
    // reset requests. A completed sign-in should not exhaust a school's NAT.
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode === 200 && !!res.getHeader('set-cookie'),
    windowMs: 15 * 60 * 1000,
    limit: 25,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  });
  const tokenOf = (req) =>
    req.headers.cookie?.match(/(?:^|; )pathways_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  async function signIn(req, res, user) {
    const token = randomBytes(32).toString('hex');
    const previous = tokenOf(req);
    const signedIn = await db.$transaction(async (tx) => {
      if (previous) await tx.loginSession.deleteMany({ where: { digest: digest(previous) } });
      if (user.passwordHash) {
        const [current] =
          await tx.$queryRaw`SELECT "passwordHash" FROM "Account" WHERE id=${user.id} FOR UPDATE`;
        if (current?.passwordHash !== user.passwordHash) return false;
        if (!(await secondFactor(tx, user, req.body?.otp))) return false;
        await audit(tx, user, 'Signed in');
      }
      await tx.loginSession.deleteMany({
        where: { accountId: user.id, expires: { lte: new Date() } },
      });
      await tx.loginSession.create({
        data: {
          digest: digest(token),
          accountId: user.id,
          expires: new Date(Date.now() + 7 * day),
        },
      });
      return true;
    });
    if (!signedIn)
      return res.status(401).json({ error: 'Check access or enter a fresh authenticator code.' });
    const { passwordHash, ...profile } = user;
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: 7 * day }).json(profile);
  }
  const byAddress = (req) => digest(normalize(req.body?.email));
  app.post('/api/auth/login', throttle(15, byAddress, 900000, windowStore(db, 'login')));
  app.post('/api/auth/forgot', throttle(4, byAddress, 3600000, windowStore(db, 'forgot')));
  const mailLimit = rateLimit({
    store: windowStore(db, 'mail'),
    windowMs: 15 * 60 * 1000,
    limit: 12,
    message: { error: 'Too many email requests. Try again in 15 minutes.' },
  });
  app.post('/api/auth/forgot', mailLimit, async (req, res) => {
    const email = normalize(req.body?.email);
    if (!validEmail(email)) return res.status(422).json({ error: 'Enter a valid email address.' });
    if (!mailReady())
      return res
        .status(503)
        .json({ error: 'Recovery email is currently unavailable. Please try again later.' });
    const token = randomBytes(32).toString('hex');
    const resetDigest = digest(token);
    const { count } = await db.account.updateMany({
      where: {
        email,
        OR: [{ resetExpires: null }, { resetExpires: { lt: new Date(Date.now() + 29 * 60000) } }],
      },
      data: { resetDigest, resetExpires: new Date(Date.now() + 30 * 60000) },
    });
    // Return the same response before contacting Gmail for every address.
    res.sendStatus(204);
    if (!count) return;
    const delivered = await sendMail(
      email,
      'Reset your Pathways password',
      'Choose a new password using this single-use link within 30 minutes.\n\n' +
        actionLink('reset', token) +
        '\n\nIf you did not request a reset, you can ignore this message.',
    );
    if (!delivered)
      await db.account.updateMany({
        where: { resetDigest },
        data: { resetDigest: null, resetExpires: null },
      });
  });

  app.post('/api/auth/reset', limiter, async (req, res) => {
    const { token, password } = req.body ?? {};
    if (
      typeof token !== 'string' ||
      !/^[a-f0-9]{64}$/.test(token) ||
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 256
    )
      return res
        .status(422)
        .json({ error: 'Check your link and use a password of 12–256 characters.' });
    const salt = randomBytes(16).toString('hex');
    const passwordHash = salt + ':' + (await hash(password, salt));
    const updated = await db.$transaction(async (tx) => {
      const accounts = await tx.account.updateManyAndReturn({
        where: { resetDigest: digest(token), resetExpires: { gt: new Date() } },
        data: { passwordHash, resetDigest: null, resetExpires: null },
        select: { id: true },
      });
      if (!accounts.length) return false;
      await tx.loginSession.deleteMany({ where: { accountId: accounts[0].id } });
      await audit(
        tx,
        await tx.account.findUnique({ where: { id: accounts[0].id } }),
        'Password reset',
      );
      return true;
    });
    if (!updated)
      return res
        .status(400)
        .json({ error: 'This link has expired or was already used. Request a new one.' });
    res.clearCookie(cookieName, cookieOptions).sendStatus(204);
  });
  app.post('/api/auth/login', limiter, async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof password !== 'string' || password.length > 256)
      return res.status(400).json({ error: 'Enter your email and password.' });
    const account = await db.account.findUnique({
      where: { email: normalize(email) },
      select: { ...publicFields, passwordHash: true },
    });
    const ok = await verifyPassword(account, password);
    if (!account || !ok) return res.status(401).json({ error: 'Email or password is incorrect.' });
    if (
      !req.body.otp &&
      (await db.accessPolicy.findUnique({ where: { accountId: account.id } }))?.factor
    )
      return res.status(202).json({ factorRequired: true });
    await signIn(req, res, account);
  });
  app.post(
    '/api/auth/register',
    throttle(4, byAddress, 3600000, windowStore(db, 'register')),
    limiter,
    async (req, res) => {
      const { password, invitation } = req.body ?? {};
      const email = normalize(req.body?.email);
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const schoolName = typeof req.body?.schoolName === 'string' ? req.body.schoolName.trim() : '';
      if (
        !validEmail(email) ||
        !name ||
        name.length > 100 ||
        typeof password !== 'string' ||
        password.length < 12 ||
        password.length > 256 ||
        (invitation !== undefined
          ? typeof invitation !== 'string' || !/^[a-f0-9]{64}$/.test(invitation)
          : !schoolName || schoolName.length > 150)
      )
        return res
          .status(422)
          .json({ error: 'Check the form. Use a password of 12–256 characters.' });
      if (invitation === undefined && (secureTransport || mailReady())) {
        if (!mailReady())
          return res.status(503).json({ error: 'School verification is unavailable.' });
        if (!req.body.code) {
          const sent = await sendMail(
            email,
            'Verify your Pathways school email',
            'To create your school workspace, enter this code within 15 minutes:\n\n' +
              schoolCode(email) +
              '\n\nDo not share this code. Ignore this email if you did not request it.',
          );
          if (!sent)
            return res
              .status(503)
              .json({ error: 'Could not send your verification code. Please try again.' });
          return res.status(202).json({ verificationRequired: true });
        }
        if (!validSchoolCode(email, req.body.code))
          return res.status(422).json({
            error: 'Invalid or expired code. Check your email or restart school creation.',
          });
      }
      const salt = randomBytes(16).toString('hex');
      const passwordHash = salt + ':' + (await hash(password, salt));
      const user = await db.$transaction(async (tx) => {
        let schoolId, assignedRole;
        if (invitation) {
          const where = { digest: digest(invitation), email, expires: { gt: new Date() } };
          const invite = await tx.invitation.findFirst({ where });
          if (!invite || !(await tx.invitation.deleteMany({ where })).count) return null;
          schoolId = invite.schoolId;
          assignedRole = invite.role;
        } else {
          schoolId = (
            await tx.school.create({
              data: { name: schoolName, ...(secureTransport ? { review: { create: {} } } : {}) },
            })
          ).id;
          assignedRole = 'SCHOOL_ADMIN';
        }
        return tx.account.create({
          data: {
            name,
            email,
            passwordHash,
            role: assignedRole,
            ...(assignedRole === 'STUDENT' && secureTransport
              ? { studentReview: { create: {} } }
              : {}),
            school: { connect: { id: schoolId } },
            workspace: { create: { id: randomBytes(32).toString('hex') } },
          },
          select: { ...publicFields, passwordHash: true },
        });
      });
      if (!user)
        return res
          .status(400)
          .json({ error: 'Invitation is invalid, expired, already used, or for another email.' });
      await signIn(req, res, user);
    },
  );
  app.use('/api', async (req, res, next) => {
    const token = tokenOf(req);
    const session =
      token &&
      (await db.loginSession.findFirst({
        where: { digest: digest(token), expires: { gt: new Date() } },
        select: { account: { select: publicFields } },
      }));
    if (!session) return res.status(401).json({ error: 'Sign in to continue.' });
    if (
      (
        await db.accessPolicy.findUnique({
          where: { accountId: session.account.id },
          select: { disabled: true },
        })
      )?.disabled
    )
      return res.sendStatus(401);
    req.sessionDigest = digest(token);
    req.user = session.account;
    req.workspace = req.user.workspaceId;
    next();
  });
  accountLimits(app, db);
  reviews(app, db, role);
  controls(app, db, role, verifyPassword);
  app.get('/api/auth/me', (req, res) => res.json(req.user));
  app.post('/api/auth/logout', async (req, res) => {
    await db.loginSession.deleteMany({ where: { digest: digest(tokenOf(req)) } });
    res.clearCookie(cookieName, cookieOptions).sendStatus(204);
  });
  app.post('/api/invitations', role('SCHOOL_ADMIN'), mailLimit, async (req, res) => {
    const review = await db.schoolReview.findUnique({ where: { schoolId: req.user.schoolId } });
    if (review && !review.approvedAt)
      return res
        .status(403)
        .json({ error: 'School affiliation review is pending. Open Account for instructions.' });
    const email = normalize(req.body?.email),
      assignedRole = req.body?.role;
    if (!validEmail(email) || !['STUDENT', 'COUNSELOR', 'SCHOOL_ADMIN'].includes(assignedRole))
      return res.status(422).json({ error: 'Choose an email and a valid role.' });
    const token = randomBytes(32).toString('hex');
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "School" WHERE id=${req.user.schoolId} FOR UPDATE`;
      await tx.invitation.deleteMany({ where: { schoolId: req.user.schoolId, email } });
      await audit(tx, req.user, 'Invitation created · ' + assignedRole);
      await tx.invitation.create({
        data: {
          email,
          role: assignedRole,
          schoolId: req.user.schoolId,
          digest: digest(token),
          expires: new Date(Date.now() + 2 * day),
        },
      });
    });
    const roleName = { STUDENT: 'student', COUNSELOR: 'counselor', SCHOOL_ADMIN: 'school admin' }[
      assignedRole
    ];
    const sent = await sendMail(
      email,
      'Your Pathways school invitation',
      'You have been invited to join Pathways as a ' +
        roleName +
        '. Open the link and register with this email address.\n\n' +
        actionLink('invite', token) +
        '\n\nThis link works once and expires in 48 hours. If you were not expecting an invitation, ignore this email.',
    );
    // Only local development without a mail transport supports manual links.
    if (!secureTransport && !mailReady()) return res.json({ token, sent });
    if (!sent) {
      await db.invitation.deleteMany({ where: { digest: digest(token) } });
      return res
        .status(503)
        .json({ error: 'Email delivery was not confirmed. Please send a new invitation.' });
    }
    res.json({ sent: true });
  });
}
