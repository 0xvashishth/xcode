import { describe, it, expect } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import { createStatsService } from '../src/services/statsService.js';

describe('statsService', () => {
  it('summarises table counts and executions per language', () => {
    const db = createDatabase(':memory:');
    const stats = createStatsService(db);
    expect(stats.summary()).toMatchObject({ quizzes: 6, attempts: 0, executions: 0, snippets: 0, messages: 0, executionsByLanguage: [] });
    expect(stats.summary().questions).toBeGreaterThan(80);

    stats.recordExecution({ language: 'python', phase: 'run', exitCode: 0, durationMs: 12, timedOut: false });
    stats.recordExecution({ language: 'python', phase: 'run', exitCode: 1, timedOut: true });
    stats.recordExecution({ language: 'c', phase: 'compile', exitCode: 1, durationMs: 3, timedOut: false });

    const summary = stats.summary();
    expect(summary.executions).toBe(3);
    expect(summary.executionsByLanguage).toEqual([
      { language: 'python', runs: 2 },
      { language: 'c', runs: 1 },
    ]);
    const rows = db.prepare('SELECT duration_ms, timed_out FROM executions ORDER BY id').all();
    expect(rows[1]).toEqual({ duration_ms: 0, timed_out: 1 });
  });
});
