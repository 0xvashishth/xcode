import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';

export function executeRouter({ runner, stats }) {
  const router = Router();

  router.get(
    '/languages',
    asyncHandler(async (req, res) => {
      await runner.probeAll();
      res.json({ languages: runner.listLanguages() });
    }),
  );

  router.post(
    '/execute',
    asyncHandler(async (req, res) => {
      const { language, code, stdin } = req.body ?? {};
      const result = await runner.run({ language, code, stdin });
      stats.recordExecution(result);
      res.json(result);
    }),
  );

  router.post(
    '/lint',
    asyncHandler(async (req, res) => {
      const { language, code } = req.body ?? {};
      res.json(await runner.lint({ language, code }));
    }),
  );

  return router;
}
