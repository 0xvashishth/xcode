import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { createDatabase } from './db/connection.js';
import { createQuizService } from './services/quizService.js';
import { createRunner } from './services/runner.js';
import { createSnippetService } from './services/snippetService.js';
import { createStatsService } from './services/statsService.js';
import { createAuthService } from './services/authService.js';
import { createWorkspaceService } from './services/workspaceService.js';
import { attachUser, createRateLimiter } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { workspacesRouter } from './routes/workspaces.js';
import { createAiService } from './services/aiService.js';
import { aiRouter } from './routes/ai.js';
import { createCollabServer } from './collab/collabServer.js';
import { healthRouter } from './routes/health.js';
import { executeRouter } from './routes/execute.js';
import { quizzesRouter } from './routes/quizzes.js';
import { snippetsRouter } from './routes/snippets.js';
import { statsRouter } from './routes/stats.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

/**
 * Build the Express application. All dependencies can be injected, which keeps
 * the app easy to test with an in-memory database and a fake code runner.
 *
 * @param {object} options
 * @param {import('node:sqlite').DatabaseSync} [options.db]
 * @param {object} [options.runner]
 * @param {object} [options.config]
 */
export function createApp({ db, runner, config = {} } = {}) {
  const database = db ?? createDatabase(config.dbPath ?? ':memory:');
  const codeRunner =
    runner ??
    createRunner({
      tmpDir: config.tmpDir ?? path.join(process.cwd(), 'tmp'),
      timeoutMs: config.execTimeoutMs,
      maxOutput: config.execMaxOutput,
      maxCodeLength: config.maxCodeLength,
    });

  const collabHooks = {};
  const services = {
    quizzes: createQuizService(database),
    runner: codeRunner,
    snippets: createSnippetService(database, { maxCodeLength: config.maxCodeLength }),
    stats: createStatsService(database),
    auth: createAuthService(database, { sessionTtlDays: config.sessionTtlDays }),
    workspaces: createWorkspaceService(database, {
      maxWorkspacesPerUser: config.maxWorkspacesPerUser,
      maxFilesPerWorkspace: config.maxFilesPerWorkspace,
      maxFileSize: config.maxFileSize,
      hooks: collabHooks,
    }),
    rateLimiter: createRateLimiter({ limit: config.authRateLimit ?? 30 }),
    ai: createAiService(database, { secret: config.aiSecret, timeoutMs: config.aiTimeoutMs, fetchImpl: config.aiFetch }),
    aiRateLimiter: createRateLimiter({ limit: config.aiRateLimit ?? 60, keyFn: (req) => `user:${req.user?.id ?? req.ip}` }),
    config,
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ?? false);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(attachUser(services.auth));

  app.use('/api/health', healthRouter());
  app.use('/api/auth', authRouter(services));
  app.use('/api/workspaces', workspacesRouter(services));
  app.use('/api/ai', aiRouter(services));
  app.use('/api', executeRouter(services));
  app.use('/api/quizzes', quizzesRouter(services));
  app.use('/api/snippets', snippetsRouter(services));
  app.use('/api/stats', statsRouter(services));
  app.use('/api', notFoundHandler);

  // In production the built React app is served by this same process.
  const dist = config.clientDist;
  if (dist && fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);

  app.locals.db = database;
  app.locals.services = services;

  /**
   * Attach the real-time collaboration WebSocket endpoint to an HTTP server
   * (`const server = app.listen(); app.locals.attachCollab(server)`).
   */
  app.locals.attachCollab = (server, options = {}) => {
    const collab = createCollabServer({ server, auth: services.auth, workspaces: services.workspaces, db: database, ...options });
    Object.assign(collabHooks, collab.hooks);
    services.collab = collab;
    return collab;
  };
  return app;
}
