import { rateLimit } from 'express-rate-limit';

export const secureTransport = process.env.RENDER === 'true' ||
  process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';

export function protect(app) {
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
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
    if (site && !['none','same-origin'].includes(site)) return res.sendStatus(403);
    if (!['GET','HEAD'].includes(req.method)) {
      if (req.get('X-Pathways') !== 'web') return res.sendStatus(403);
      if (req.is('application/json') === false) return res.sendStatus(415);
    }
    next();
  });
}

export function throttle(limit, keyGenerator, windowMs = 60_000) {
  return rateLimit({
    windowMs, limit, keyGenerator, standardHeaders: 'draft-7', legacyHeaders: false,
    message: {error: 'Too many requests. Please try again later.'},
  });
}

export function accountLimits(app) {
  const byUser = req => req.user.id;
  const writes = throttle(90, byUser);
  app.use('/api', (req,res,next) => {
    if (req.get('X-Pathways-Account') && req.get('X-Pathways-Account') !== req.user.id)
      return res.status(401).json({error:'Your account changed. Please sign in again.'});
    if (['GET','HEAD'].includes(req.method)) return next();
    return writes(req,res,next);
  });
  app.post('/api/reflection', throttle(6, byUser));
  app.post('/api/assessment', throttle(6, byUser));
  app.post('/api/invitations', throttle(20, req => req.user.schoolId, 3600000));
}
