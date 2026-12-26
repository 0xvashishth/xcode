import { Router } from 'express';

export function quizzesRouter({ quizzes }) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json({ quizzes: quizzes.list() });
  });

  router.get('/:slug', (req, res) => {
    res.json(quizzes.get(req.params.slug));
  });

  router.get('/:slug/attempts', (req, res) => {
    res.json({ attempts: quizzes.attempts(req.params.slug, req.query.limit) });
  });

  router.post('/:slug/submit', (req, res) => {
    res.status(201).json(quizzes.submit(req.params.slug, req.body ?? {}));
  });

  return router;
}
