import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { TEMPLATES } from '../data/templates.js';
import { badRequest } from '../errors.js';

export function workspacesRouter({ workspaces, runner, stats }) {
  const router = Router();
  router.use(requireAuth);

  router.get('/templates', (req, res) => {
    res.json({ templates: Object.entries(TEMPLATES).map(([id, t]) => ({ id, label: t.label, entry: t.entry, files: t.files.map((f) => f.path) })) });
  });

  router.get('/', (req, res) => {
    res.json({ workspaces: workspaces.list(req.user.id) });
  });

  // ── share links (must come before /:id routes) ─────────────
  router.get('/join/:token', (req, res) => {
    res.json(workspaces.inspectShareLink(req.params.token));
  });

  router.post('/join/:token', (req, res) => {
    res.json(workspaces.joinByLink(req.user.id, req.params.token));
  });

  router.post('/', (req, res) => {
    res.status(201).json(workspaces.create(req.user.id, req.body ?? {}));
  });

  router.get('/:id', (req, res) => {
    res.json(workspaces.get(req.user.id, req.params.id));
  });

  router.patch('/:id', (req, res) => {
    res.json(workspaces.update(req.user.id, req.params.id, req.body ?? {}));
  });

  router.delete('/:id', (req, res) => {
    res.json(workspaces.remove(req.user.id, req.params.id));
  });

  // ── sharing ────────────────────────────────────────────────
  router.get('/:id/shares', (req, res) => {
    res.json(workspaces.shares(req.user.id, req.params.id));
  });

  router.post('/:id/shares', (req, res) => {
    res.status(201).json(workspaces.share(req.user.id, req.params.id, req.body ?? {}));
  });

  router.delete('/:id/shares/:userId', (req, res) => {
    res.json(workspaces.unshare(req.user.id, req.params.id, req.params.userId));
  });

  router.post('/:id/leave', (req, res) => {
    res.json(workspaces.leave(req.user.id, req.params.id));
  });

  router.post('/:id/share-links', (req, res) => {
    res.status(201).json(workspaces.createShareLink(req.user.id, req.params.id, req.body ?? {}));
  });

  router.delete('/:id/share-links/:token', (req, res) => {
    res.json(workspaces.revokeShareLink(req.user.id, req.params.id, req.params.token));
  });

  // ── files ──────────────────────────────────────────────────
  router.get('/:id/files', (req, res) => {
    res.json(workspaces.readFile(req.user.id, req.params.id, req.query.path));
  });

  router.put('/:id/files', (req, res) => {
    res.json(workspaces.saveFile(req.user.id, req.params.id, req.body ?? {}));
  });

  router.post('/:id/folders', (req, res) => {
    res.status(201).json(workspaces.createFolder(req.user.id, req.params.id, req.body?.path));
  });

  router.post('/:id/files/move', (req, res) => {
    res.json(workspaces.move(req.user.id, req.params.id, req.body ?? {}));
  });

  router.delete('/:id/files', (req, res) => {
    res.json(workspaces.removePath(req.user.id, req.params.id, req.query.path));
  });

  // ── run / lint the whole project ───────────────────────────
  router.post(
    '/:id/run',
    asyncHandler(async (req, res) => {
      const { entry, stdin, overrides } = req.body ?? {};
      const { workspace, files } = workspaces.snapshot(req.user.id, req.params.id);
      const merged = applyOverrides(files, overrides);
      const result = await runner.runProject({ files: merged, entry: entry || workspace.entry, stdin });
      stats.recordExecution(result);
      res.json(result);
    }),
  );

  router.post(
    '/:id/lint',
    asyncHandler(async (req, res) => {
      const { path, content } = req.body ?? {};
      const { files } = workspaces.snapshot(req.user.id, req.params.id);
      const merged = applyOverrides(files, content === undefined ? undefined : { [path]: content });
      res.json(await runner.lintProject({ files: merged, path }));
    }),
  );

  return router;
}

/** Unsaved editor buffers can be sent as `{ path: content }` to run/lint without saving. */
export function applyOverrides(files, overrides) {
  if (overrides === undefined || overrides === null) return files;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) throw badRequest('"overrides" must be an object mapping path -> content');
  const byPath = new Map(files.map((f) => [f.path, { ...f }]));
  for (const [p, content] of Object.entries(overrides)) {
    if (typeof content !== 'string') throw badRequest(`Override for "${p}" must be a string`);
    if (!byPath.has(p)) throw badRequest(`Cannot override "${p}": it is not a file in this workspace`);
    byPath.get(p).content = content;
  }
  return [...byPath.values()];
}
