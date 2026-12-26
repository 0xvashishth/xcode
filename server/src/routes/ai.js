import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';

export function aiRouter({ ai, aiRateLimiter }) {
  const router = Router();
  const limited = aiRateLimiter ? [aiRateLimiter] : [];

  router.get('/presets', (req, res) => {
    res.json({ presets: ai.presets() });
  });

  router.use(requireAuth);

  router.get('/settings', (req, res) => {
    res.json(ai.getSettings(req.user.id));
  });

  router.put('/settings', (req, res) => {
    res.json(ai.updateSettings(req.user.id, req.body ?? {}));
  });

  router.delete('/settings/key', (req, res) => {
    res.json(ai.clearApiKey(req.user.id));
  });

  router.post(
    '/test',
    ...limited,
    asyncHandler(async (req, res) => {
      res.json(await ai.testConnection(req.user.id));
    }),
  );

  router.post(
    '/chat',
    ...limited,
    asyncHandler(async (req, res) => {
      res.json(await ai.chat(req.user.id, req.body ?? {}));
    }),
  );

  router.post(
    '/complete',
    ...limited,
    asyncHandler(async (req, res) => {
      res.json(await ai.complete(req.user.id, req.body ?? {}));
    }),
  );

  return router;
}
