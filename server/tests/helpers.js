import { createDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';

/** A fake runner whose behaviour can be scripted per-test. */
export function fakeRunner(overrides = {}) {
  return {
    listLanguages: () => [
      { id: 'c', label: 'C', extension: 'c', filename: 'main.c', compiled: true, lint: true, available: true },
      { id: 'python', label: 'Python', extension: 'py', filename: 'main.py', compiled: false, lint: true, available: true },
      { id: 'php', label: 'PHP', extension: 'php', filename: 'main.php', compiled: false, lint: true, available: false },
    ],
    isAvailable: (id) => id !== 'php',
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
    ...overrides,
  };
}

export function testApp(options = {}) {
  const db = createDatabase(':memory:');
  const runner = options.runner ?? fakeRunner();
  const app = createApp({ db, runner, config: options.config ?? {} });
  return { app, db, runner };
}
