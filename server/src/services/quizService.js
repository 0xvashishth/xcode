import { badRequest, notFound } from '../errors.js';

const MAX_PLAYER_LENGTH = 40;

function mapQuizRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    icon: row.icon,
    accent: row.accent,
    questionCount: row.question_count ?? 0,
    attemptCount: row.attempt_count ?? 0,
    averageScore: row.avg_pct == null ? null : Math.round(row.avg_pct),
  };
}

function sanitizePlayer(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return trimmed ? trimmed.slice(0, MAX_PLAYER_LENGTH) : 'Anonymous';
}

export function createQuizService(db) {
  const listStmt = db.prepare(`
    SELECT q.*,
      (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) AS question_count,
      (SELECT COUNT(*) FROM attempts WHERE quiz_id = q.id) AS attempt_count,
      (SELECT AVG(score * 100.0 / total) FROM attempts WHERE quiz_id = q.id) AS avg_pct
    FROM quizzes q
    ORDER BY q.position ASC, q.id ASC
  `);
  const bySlugStmt = db.prepare(`
    SELECT q.*,
      (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) AS question_count,
      (SELECT COUNT(*) FROM attempts WHERE quiz_id = q.id) AS attempt_count,
      (SELECT AVG(score * 100.0 / total) FROM attempts WHERE quiz_id = q.id) AS avg_pct
    FROM quizzes q WHERE q.slug = ?
  `);
  const questionsStmt = db.prepare(
    'SELECT id, position, text, choices, answer FROM questions WHERE quiz_id = ? ORDER BY position ASC',
  );
  const insertAttempt = db.prepare(
    'INSERT INTO attempts (quiz_id, player, score, total, answers) VALUES (?, ?, ?, ?, ?)',
  );
  const attemptsStmt = db.prepare(`
    SELECT id, player, score, total, created_at
    FROM attempts WHERE quiz_id = ?
    ORDER BY score DESC, created_at ASC, id ASC
    LIMIT ?
  `);

  function requireQuiz(slug) {
    const row = bySlugStmt.get(slug);
    if (!row) throw notFound(`Quiz "${slug}" not found`);
    return row;
  }

  return {
    /** All quizzes with aggregate stats (no questions). */
    list() {
      return listStmt.all().map(mapQuizRow);
    },

    /** A single quiz with its questions; answers are stripped for the client. */
    get(slug) {
      const row = requireQuiz(slug);
      const questions = questionsStmt.all(row.id).map((question) => ({
        id: question.id,
        text: question.text,
        choices: JSON.parse(question.choices),
      }));
      return { ...mapQuizRow(row), questions };
    },

    /**
     * Grade a submission and persist the attempt.
     * @param {string} slug
     * @param {{ answers: Record<string, string>, player?: string }} submission
     */
    submit(slug, submission = {}) {
      const row = requireQuiz(slug);
      const answers = submission.answers;
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
        throw badRequest('"answers" must be an object mapping questionId -> choice');
      }
      const questions = questionsStmt.all(row.id);
      if (questions.length === 0) throw badRequest('Quiz has no questions');

      const results = questions.map((question) => {
        const given = answers[question.id] ?? answers[String(question.id)] ?? null;
        const correct = given !== null && given === question.answer;
        return { questionId: question.id, given, correctAnswer: question.answer, correct };
      });
      const score = results.filter((r) => r.correct).length;
      const total = questions.length;
      const player = sanitizePlayer(submission.player);
      const { lastInsertRowid } = insertAttempt.run(row.id, player, score, total, JSON.stringify(answers));

      return {
        attemptId: Number(lastInsertRowid),
        quiz: row.slug,
        player,
        score,
        total,
        percentage: Math.round((score / total) * 100),
        results,
      };
    },

    /** Leaderboard: best attempts for a quiz. */
    attempts(slug, limit = 10) {
      const row = requireQuiz(slug);
      const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 100);
      return attemptsStmt.all(row.id, safeLimit).map((attempt) => ({
        id: attempt.id,
        player: attempt.player,
        score: attempt.score,
        total: attempt.total,
        percentage: Math.round((attempt.score / attempt.total) * 100),
        createdAt: attempt.created_at,
      }));
    },
  };
}
