import { tooMany, unauthorized } from '../errors.js';

export const SESSION_COOKIE = 'xcode_session';

/** Tiny cookie parser (we only need one cookie; avoids a dependency). */
export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    const key = part.slice(0, i).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[key] = part.slice(i + 1).trim();
    }
  }
  return out;
}

export function tokenFromRequest(req) {
  const auth = req.headers.authorization;
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
}

export function setSessionCookie(res, token, expiresAt, { secure = false } = {}) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${new Date(expiresAt).toUTCString()}`,
  ];
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  res.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
}

/** Resolve the session on every request; never fails on its own. */
export function attachUser(auth) {
  return (req, res, next) => {
    const token = tokenFromRequest(req);
    req.sessionToken = token;
    req.user = auth.authenticate(token);
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  return next();
}

/**
 * Fixed-window rate limiter keyed by client IP (in-memory; fine for a single
 * instance). Used on credential endpoints to slow down brute force attempts.
 */
export function createRateLimiter({ limit = 30, windowMs = 10 * 60 * 1000, now = () => Date.now(), keyFn } = {}) {
  const hits = new Map();
  const middleware = (req, res, next) => {
    const key = keyFn ? keyFn(req) : (req.ip ?? req.socket?.remoteAddress ?? 'unknown');
    const current = now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= current) {
      hits.set(key, { count: 1, resetAt: current + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > limit) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - current) / 1000)));
      return next(tooMany());
    }
    return next();
  };
  middleware.reset = () => hits.clear();
  return middleware;
}
