import { QUIZZES } from '../data/quizzes.js';
import { transaction } from './transaction.js';

/**
 * Insert the default quizzes if they are not present yet. Safe to run on every
 * boot: existing quizzes (matched by slug) are left untouched.
 *
 * @returns {{ inserted: number, skipped: number }}
 */
export function seedQuizzes(db, quizzes = QUIZZES) {
  const findQuiz = db.prepare('SELECT id FROM quizzes WHERE slug = ?');
  const insertQuiz = db.prepare(
    'INSERT INTO quizzes (slug, title, description, icon, accent, position) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const insertQuestion = db.prepare(
    'INSERT INTO questions (quiz_id, position, text, choices, answer) VALUES (?, ?, ?, ?, ?)',
  );

  const summary = { inserted: 0, skipped: 0 };
  transaction(db, () => {
    quizzes.forEach((quiz, position) => {
      if (findQuiz.get(quiz.slug)) {
        summary.skipped += 1;
        return;
      }
      const { lastInsertRowid } = insertQuiz.run(
        quiz.slug,
        quiz.title,
        quiz.description ?? '',
        quiz.icon ?? '',
        quiz.accent ?? '#ff3cf0',
        position,
      );
      quiz.questions.forEach((question, index) => {
        insertQuestion.run(lastInsertRowid, index, question.text, JSON.stringify(question.choices), question.answer);
      });
      summary.inserted += 1;
    });
  });
  return summary;
}
