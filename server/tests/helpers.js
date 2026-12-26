import { createDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/errors.js';

/** A fake runner whose behaviour can be scripted per-test. */
export function fakeRunner(overrides = {}) {
  return {
    listLanguages: () => [
      { id: 'c', label: 'C', extension: 'c', filename: 'main.c', compiled: true, lint: true, available: true },
      { id: 'python', label: 'Python', extension: 'py', filename: 'main.py', compiled: false, lint: true, available: true },
      { id: 'php', label: 'PHP', extension: 'php', filename: 'main.php', compiled: false, lint: true, available: false },
    ],
    isAvailable: (id) => id !== 'php',
    probeAll: async () => ({ c: true, python: true, php: false }),
    lint: async ({ language, code }) => ({
      language,
      supported: true,
      diagnostics: code.includes('oops') ? [{ line: 1, column: 1, severity: 'error', message: 'oops', source: 'fake' }] : [],
      durationMs: 1,
    }),
    run: async ({ language, code, stdin = '' }) => ({
      language,
      phase: 'run',
      ok: true,
      stdout: `${code.length}:${stdin}`,
      stderr: '',
      exitCode: 0,
      timedOut: false,
      truncated: false,
      durationMs: 5,
    }),
    runProject: async ({ files, entry, stdin = '' }) => {
      const entryFile = files.find((f) => f.path === entry);
      if (!entryFile) throw new HttpError(400, `Entry file "${entry}" does not exist in the workspace`);
      return {
        language: 'python',
        entry,
        phase: 'run',
        ok: true,
        stdout: `ran ${entry} (${files.length} files) ${entryFile.content.length}:${stdin}`,
        stderr: '',
        exitCode: 0,
        timedOut: false,
        truncated: false,
        durationMs: 3,
      };
    },
    lintProject: async ({ files, path }) => {
      const target = files.find((f) => f.path === path);
      return {
        language: 'python',
        path,
        supported: true,
        diagnostics: target?.content.includes('oops') ? [{ line: 1, column: 1, severity: 'error', message: 'oops', source: 'fake' }] : [],
        durationMs: 1,
      };
    },
    ...overrides,
  };
}

/** Create a user through the API and return a supertest agent with its session cookie. */
export async function signupAgent(app, { username = 'ada', email = 'ada@example.com', password = 'password123' } = {}) {
  const { default: request } = await import('supertest');
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/signup').send({ username, email, password });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user, token: res.body.token };
}

export function testApp(options = {}) {
  const db = createDatabase(':memory:');
  const runner = options.runner ?? fakeRunner();
  const app = createApp({ db, runner, config: options.config ?? {} });
  return { app, db, runner };
}
