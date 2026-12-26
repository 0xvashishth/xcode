import { Router } from 'express';

export function contactRouter({ contact }) {
  const router = Router();

  router.post('/', (req, res) => {
    const message = contact.create(req.body ?? {});
    res.status(201).json({ message: 'Thanks! Your message has been received.', id: message.id });
  });

  router.get('/', (req, res) => {
    res.json({ messages: contact.list(req.query.limit) });
  });

  router.get('/:id', (req, res) => {
    res.json(contact.get(req.params.id));
  });

  return router;
}
