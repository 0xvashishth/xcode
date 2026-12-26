export function createStatsService(db) {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const insertExecution = db.prepare(
    'INSERT INTO executions (language, phase, exit_code, duration_ms, timed_out) VALUES (?, ?, ?, ?, ?)',
  );
  const perLanguage = db.prepare(
    'SELECT language, COUNT(*) AS runs FROM executions GROUP BY language ORDER BY runs DESC',
  );

  return {
    recordExecution(result) {
      insertExecution.run(
        result.language ?? 'unknown',
        result.phase ?? 'run',
        result.exitCode ?? null,
        result.durationMs ?? 0,
        result.timedOut ? 1 : 0,
      );
    },
    summary() {
      return {
        quizzes: count('quizzes'),
        questions: count('questions'),
        attempts: count('attempts'),
        executions: count('executions'),
        snippets: count('snippets'),
        messages: count('contact_messages'),
        executionsByLanguage: perLanguage.all().map((row) => ({ language: row.language, runs: row.runs })),
      };
    },
  };
}
