import { Router } from 'express';

export function statsRouter({ stats }) {
  const router = Router();
  router.get('/', (req, res) => {
    res.json(stats.summary());
  });
  return router;
}
