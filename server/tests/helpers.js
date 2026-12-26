import { createDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';

/** A fake runner whose behaviour can be scripted per-test. */
export function fakeRunner(overrides = {}) {
  return {
    listLanguages: () => [
      { id: 'c', label: 'C', extension: 'c', compiled: true, available: true },
      { id: 'python', label: 'Python', extension: 'py', compiled: false, available: true },
      { id: 'php', label: 'PHP', extension: 'php', compiled: false, available: false },
    ],
    isAvailable: (id) => id !== 'php',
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
