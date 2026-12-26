import { Router } from 'express';

export function snippetsRouter({ snippets }) {
  const router = Router();

  router.post('/', (req, res) => {
    res.status(201).json(snippets.create(req.body ?? {}));
  });

  router.get('/:id', (req, res) => {
    res.json(snippets.get(req.params.id));
  });

  return router;
}
