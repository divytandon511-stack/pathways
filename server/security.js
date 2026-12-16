import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';

export const secureTransport =
  process.env.RENDER === 'true' ||
  process.env.NODE_ENV === 'production' ||
  process.env.COOKIE_SECURE === 'true';

export function protect(app) {
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (secureTransport) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const site = req.get('Sec-Fetch-Site');
    if (site && !['none', 'same-origin'].includes(site)) return res.sendStatus(403);
    if (!['GET', 'HEAD'].includes(req.method)) {
      if (req.get('X-Pathways') !== 'web') return res.sendStatus(403);
      if (req.is('application/json') === false) return res.sendStatus(415);
    }
    next();
  });
}

export function throttle(limit, keyGenerator, windowMs = 60_000, store) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator,
    ...(store ? { store } : {}),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
  });
}

export function accountLimits(app, db) {
  const byUser = (req) => req.user.id;
  const writes = throttle(90, byUser, 60000, windowStore(db, 'writes'));
  app.use('/api', (req, res, next) => {
    if (req.get('X-Pathways-Account') && req.get('X-Pathways-Account') !== req.user.id)
      return res.status(401).json({ error: 'Your account changed. Please sign in again.' });
    if (['GET', 'HEAD'].includes(req.method)) return next();
    return writes(req, res, next);
  });
  app.post('/api/reflection', throttle(6, byUser, 60000, windowStore(db, 'reflection')));
  app.post('/api/assessment', throttle(6, byUser, 60000, windowStore(db, 'assessment')));
  app.post(
    '/api/invitations',
    throttle(20, (req) => req.user.schoolId, 3600000, windowStore(db, 'invite')),
  );
}

// A shared fixed window for authentication and mail across processes and restarts.
export function windowStore(db, scope) {
  let ms;
  const digest = (k) =>
    createHash('sha256')
      .update(scope + '|' + k)
      .digest('hex');
  return {
    prefix: scope + '|',
    init(options) {
      ms = options.windowMs;
    },
    async increment(k) {
      const [row] = await db.$queryRaw`
        INSERT INTO "RequestWindow" ("key",hits,expires) VALUES
        (${digest(k)},1,timezone('UTC',now()) + ${ms} * interval '1 millisecond')
        ON CONFLICT ("key") DO UPDATE SET
          hits=CASE WHEN "RequestWindow".expires<=timezone('UTC',now()) THEN 1 ELSE "RequestWindow".hits+1 END,
          expires=CASE WHEN "RequestWindow".expires<=timezone('UTC',now()) THEN excluded.expires ELSE "RequestWindow".expires END
        RETURNING hits,expires`;
      if (Math.random() < 0.02)
        await db.requestWindow.deleteMany({ where: { expires: { lt: new Date() } } });
      return { totalHits: row.hits, resetTime: row.expires };
    },
    async decrement(k) {
      await db.requestWindow.updateMany({
        where: { key: digest(k), hits: { gt: 0 } },
        data: { hits: { decrement: 1 } },
      });
    },
    async resetKey(k) {
      await db.requestWindow.deleteMany({ where: { key: digest(k) } });
    },
  };
}
