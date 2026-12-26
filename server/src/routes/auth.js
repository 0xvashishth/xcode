import { Router } from 'express';
import { clearSessionCookie, requireAuth, setSessionCookie } from '../middleware/auth.js';

export function authRouter({ auth, config = {}, rateLimiter }) {
  const router = Router();
  const cookieOptions = { secure: Boolean(config.cookieSecure) };
  const limited = rateLimiter ? [rateLimiter] : [];

  router.post('/signup', ...limited, (req, res) => {
    const { user, token, expiresAt } = auth.signup(req.body ?? {});
    setSessionCookie(res, token, expiresAt, cookieOptions);
    res.status(201).json({ user, token, expiresAt });
  });

  router.post('/login', ...limited, (req, res) => {
    const { user, token, expiresAt } = auth.login(req.body ?? {});
    setSessionCookie(res, token, expiresAt, cookieOptions);
    res.json({ user, token, expiresAt });
  });

  router.post('/logout', (req, res) => {
    auth.logout(req.sessionToken);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.post('/logout-all', requireAuth, (req, res) => {
    auth.logoutEverywhere(req.user.id);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    res.json({ user: req.user ?? null });
  });

  return router;
}
