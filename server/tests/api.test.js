import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { testApp, fakeRunner } from './helpers.js';
import { createApp } from '../src/app.js';

describe('API', () => {
  let app;
  let db;

  beforeEach(() => {
    ({ app, db } = testApp());
  });

  describe('GET /api/health', () => {
    it('reports ok', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(typeof res.body.uptime).toBe('number');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });
  });

  describe('languages & execute', () => {
    it('GET /api/languages lists runtimes', async () => {
      const res = await request(app).get('/api/languages');
      expect(res.status).toBe(200);
      expect(res.body.languages.length).toBe(3);
      expect(res.body.languages.find((l) => l.id === 'php').available).toBe(false);
    });

    it('POST /api/execute runs code and records an execution', async () => {
      const res = await request(app).post('/api/execute').send({ language: 'python', code: 'print(1)', stdin: 'abc' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ language: 'python', ok: true, stdout: '8:abc' });
      const stats = await request(app).get('/api/stats');
      expect(stats.body.executions).toBe(1);
      expect(stats.body.executionsByLanguage).toEqual([{ language: 'python', runs: 1 }]);
    });

    it('POST /api/execute surfaces runner errors as JSON', async () => {
      const runner = fakeRunner({
        run: async () => {
          const { badRequest } = await import('../src/errors.js');
          throw badRequest('Unsupported language "rust"');
        },
      });
      const { app: errApp } = testApp({ runner });
      const res = await request(errApp).post('/api/execute').send({ language: 'rust', code: 'x' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Unsupported language/);
    });

    it('POST /api/lint returns diagnostics', async () => {
      const res = await request(app).post('/api/lint').send({ language: 'c', code: 'oops' });
      expect(res.status).toBe(200);
      expect(res.body.diagnostics).toHaveLength(1);
      const clean = await request(app).post('/api/lint').send({ language: 'c', code: 'fine' });
      expect(clean.body.diagnostics).toEqual([]);
    });

    it('POST /api/lint validates through the runner', async () => {
      const runner = fakeRunner({
        lint: async () => {
          const { badRequest } = await import('../src/errors.js');
          throw badRequest('Unsupported language');
        },
      });
      const { app: errApp } = testApp({ runner });
      const res = await request(errApp).post('/api/lint');
      expect(res.status).toBe(400);
    });

    it('POST /api/execute handles a missing body', async () => {
      const runner = fakeRunner({
        run: async ({ language }) => {
          if (language === undefined) {
            const { badRequest } = await import('../src/errors.js');
            throw badRequest('missing');
          }
          return {};
        },
      });
      const { app: errApp } = testApp({ runner });
      const res = await request(errApp).post('/api/execute');
      expect(res.status).toBe(400);
    });
  });

  describe('quizzes', () => {
    it('GET /api/quizzes lists quizzes', async () => {
      const res = await request(app).get('/api/quizzes');
      expect(res.status).toBe(200);
      expect(res.body.quizzes.length).toBe(6);
      expect(res.body.quizzes[0].questions).toBeUndefined();
    });

    it('GET /api/quizzes/:slug returns questions without answers', async () => {
      const res = await request(app).get('/api/quizzes/python');
      expect(res.status).toBe(200);
      expect(res.body.questions.length).toBe(15);
      expect(res.body.questions[0].answer).toBeUndefined();
    });

    it('GET /api/quizzes/:slug 404s for unknown quizzes', async () => {
      const res = await request(app).get('/api/quizzes/rust');
      expect(res.status).toBe(404);
      expect(res.body.error).toMatch(/not found/);
    });

    it('POST /api/quizzes/:slug/submit grades and lists attempts', async () => {
      const quiz = (await request(app).get('/api/quizzes/c')).body;
      const rows = db.prepare('SELECT id, answer FROM questions WHERE quiz_id = ?').all(quiz.id);
      const answers = Object.fromEntries(rows.map((r) => [r.id, r.answer]));
      const submit = await request(app).post('/api/quizzes/c/submit').send({ answers, player: 'Linus' });
      expect(submit.status).toBe(201);
      expect(submit.body).toMatchObject({ score: 15, total: 15, percentage: 100, player: 'Linus' });

      const attempts = await request(app).get('/api/quizzes/c/attempts?limit=5');
      expect(attempts.status).toBe(200);
      expect(attempts.body.attempts).toHaveLength(1);
      expect(attempts.body.attempts[0]).toMatchObject({ player: 'Linus', percentage: 100 });

      const list = await request(app).get('/api/quizzes');
      expect(list.body.quizzes.find((q) => q.slug === 'c')).toMatchObject({ attemptCount: 1, averageScore: 100 });
    });

    it('POST /api/quizzes/:slug/submit validates the body', async () => {
      const res = await request(app).post('/api/quizzes/c/submit').send({ answers: 'nope' });
      expect(res.status).toBe(400);
      const empty = await request(app).post('/api/quizzes/c/submit');
      expect(empty.status).toBe(400);
    });
  });

  describe('snippets', () => {
    it('POST + GET /api/snippets round-trips', async () => {
      const created = await request(app).post('/api/snippets').send({ language: 'c', code: 'int main(){}', title: 'T' });
      expect(created.status).toBe(201);
      expect(created.body.id).toMatch(/^[a-z0-9]{8}$/);
      const fetched = await request(app).get(`/api/snippets/${created.body.id}`);
      expect(fetched.status).toBe(200);
      expect(fetched.body).toEqual(created.body);
    });

    it('validates and 404s', async () => {
      expect((await request(app).post('/api/snippets').send({ language: 'c' })).status).toBe(400);
      expect((await request(app).post('/api/snippets')).status).toBe(400);
      expect((await request(app).get('/api/snippets/nope')).status).toBe(404);
    });
  });

  describe('error handling', () => {
    it('returns JSON 404 for unknown API routes', async () => {
      const res = await request(app).get('/api/nope');
      expect(res.status).toBe(404);
      expect(res.body.error).toMatch(/not found/);
    });

    it('rejects malformed JSON', async () => {
      const res = await request(app).post('/api/snippets').set('Content-Type', 'application/json').send('{bad json');
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Malformed JSON body');
    });

    it('rejects oversized bodies', async () => {
      const res = await request(app)
        .post('/api/snippets')
        .send({ language: 'c', code: 'x'.repeat(1100 * 1024) });
      expect(res.status).toBe(413);
    });

    it('maps unexpected errors to 500', async () => {
      const runner = fakeRunner({
        run: async () => {
          throw new Error('kaboom');
        },
      });
      const { app: errApp } = testApp({ runner });
      const res = await request(errApp).post('/api/execute').send({ language: 'c', code: 'x' });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'Internal server error' });
    });
  });

  describe('static client', () => {
    it('serves the built client and falls back to index.html', async () => {
      const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'xcode-dist-'));
      fs.writeFileSync(path.join(dist, 'index.html'), '<html><body>xcode client</body></html>');
      fs.writeFileSync(path.join(dist, 'app.js'), 'console.log(1)');
      const { app: staticApp } = testApp({ config: { clientDist: dist } });

      const index = await request(staticApp).get('/');
      expect(index.status).toBe(200);
      expect(index.text).toContain('xcode client');
      const asset = await request(staticApp).get('/app.js');
      expect(asset.text).toBe('console.log(1)');
      const deep = await request(staticApp).get('/quizzes/python');
      expect(deep.text).toContain('xcode client');
      const api404 = await request(staticApp).get('/api/missing');
      expect(api404.status).toBe(404);
      fs.rmSync(dist, { recursive: true, force: true });
    });

    it('does not serve a client when dist is missing', async () => {
      const { app: noClient } = testApp({ config: { clientDist: '/definitely/missing' } });
      const res = await request(noClient).get('/');
      expect(res.status).toBe(404);
    });
  });

  describe('createApp defaults', () => {
    it('builds its own database and runner when none are injected', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xcode-app-'));
      const defaultApp = createApp({ config: { tmpDir: tmp, clientDist: '/missing' } });
      const res = await request(defaultApp).get('/api/languages');
      expect(res.status).toBe(200);
      expect(res.body.languages.length).toBe(14);
      // availability comes from probing the toolchains, so whatever is reported really works
      const probed = await defaultApp.locals.services.runner.probeAll();
      for (const language of res.body.languages) expect(language.available).toBe(probed[language.id]);
      defaultApp.locals.db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    });
  });
});
