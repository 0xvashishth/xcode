import { Router } from 'express';

export function healthRouter() {
  const router = Router();
  router.get('/', (req, res) => {
    res.json({ status: 'ok', uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() });
  });
  return router;
}
