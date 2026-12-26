import { describe, it, expect, beforeEach } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import { createQuizService } from '../src/services/quizService.js';
import { HttpError } from '../src/errors.js';

describe('quizService', () => {
  let db;
  let quizzes;

  beforeEach(() => {
    db = createDatabase(':memory:');
    quizzes = createQuizService(db);
  });

  it('lists quizzes with counts and no questions', () => {
    const list = quizzes.list();
    expect(list.length).toBe(6);
    expect(list[0]).toMatchObject({ slug: 'html', title: 'Web Development', questionCount: 15, attemptCount: 0, averageScore: null });
    expect(list[0].questions).toBeUndefined();
    expect(list.map((q) => q.slug)).toEqual(['html', 'python', 'cpp', 'nodejs', 'php', 'c']);
  });

  it('returns a quiz with questions but strips the answers', () => {
    const quiz = quizzes.get('python');
    expect(quiz.slug).toBe('python');
    expect(quiz.questions.length).toBe(15);
    for (const question of quiz.questions) {
      expect(question).toHaveProperty('id');
      expect(question).toHaveProperty('text');
      expect(Array.isArray(question.choices)).toBe(true);
      expect(question).not.toHaveProperty('answer');
    }
  });

  it('throws 404 for an unknown quiz', () => {
    expect(() => quizzes.get('rust')).toThrow(HttpError);
    try {
      quizzes.get('rust');
    } catch (error) {
      expect(error.status).toBe(404);
    }
  });

  it('grades a submission, stores the attempt and updates aggregates', () => {
    const quiz = quizzes.get('cpp');
    const answerRows = db.prepare('SELECT id, answer FROM questions WHERE quiz_id = ?').all(quiz.id);
    const answers = {};
    // Answer the first 6 correctly and leave the rest wrong/blank.
    answerRows.slice(0, 6).forEach((row) => {
      answers[row.id] = row.answer;
    });
    answers[answerRows[6].id] = 'definitely wrong';

    const result = quizzes.submit('cpp', { answers, player: '  Grace  ' });
    expect(result).toMatchObject({ quiz: 'cpp', player: 'Grace', score: 6, total: 12, percentage: 50 });
    expect(result.attemptId).toBeGreaterThan(0);
    expect(result.results.length).toBe(12);
    expect(result.results[0]).toMatchObject({ correct: true, given: answerRows[0].answer });
    expect(result.results[6]).toMatchObject({ correct: false, given: 'definitely wrong', correctAnswer: answerRows[6].answer });
    expect(result.results[7]).toMatchObject({ correct: false, given: null });

    const updated = quizzes.get('cpp');
    expect(updated.attemptCount).toBe(1);
    expect(updated.averageScore).toBe(50);
  });

  it('accepts string keys for answers and defaults the player name', () => {
    const quiz = quizzes.get('c');
    const firstId = String(quiz.questions[0].id);
    const answerRow = db.prepare('SELECT answer FROM questions WHERE id = ?').get(quiz.questions[0].id);
    const result = quizzes.submit('c', { answers: { [firstId]: answerRow.answer } });
    expect(result.score).toBe(1);
    expect(result.player).toBe('Anonymous');
  });

  it('truncates overly long player names', () => {
    const result = quizzes.submit('c', { answers: {}, player: 'x'.repeat(100) });
    expect(result.player.length).toBe(40);
  });

  it('rejects invalid submissions', () => {
    expect(() => quizzes.submit('c', {})).toThrow(/answers/);
    expect(() => quizzes.submit('c', { answers: [] })).toThrow(/answers/);
    expect(() => quizzes.submit('c', { answers: 'nope' })).toThrow(/answers/);
    expect(() => quizzes.submit('c')).toThrow(/answers/);
    expect(() => quizzes.submit('missing', { answers: {} })).toThrow(/not found/);
  });

  it('rejects submissions for quizzes without questions', () => {
    db.prepare("INSERT INTO quizzes (slug, title) VALUES ('empty', 'Empty')").run();
    expect(() => quizzes.submit('empty', { answers: {} })).toThrow(/no questions/);
  });

  it('returns a leaderboard ordered by score with a bounded limit', () => {
    const quiz = quizzes.get('php');
    const rows = db.prepare('SELECT id, answer FROM questions WHERE quiz_id = ?').all(quiz.id);
    const allCorrect = Object.fromEntries(rows.map((r) => [r.id, r.answer]));
    quizzes.submit('php', { answers: {}, player: 'low' });
    quizzes.submit('php', { answers: allCorrect, player: 'top' });
    quizzes.submit('php', { answers: { [rows[0].id]: rows[0].answer }, player: 'mid' });

    const board = quizzes.attempts('php');
    expect(board.map((a) => a.player)).toEqual(['top', 'mid', 'low']);
    expect(board[0]).toMatchObject({ score: 15, total: 15, percentage: 100 });
    expect(board[0].createdAt).toBeTruthy();

    expect(quizzes.attempts('php', 2).length).toBe(2);
    expect(quizzes.attempts('php', 'garbage').length).toBe(3);
    expect(quizzes.attempts('php', 0).length).toBe(3); // 0 falls back to the default limit
    expect(quizzes.attempts('php', 1000).length).toBe(3);
    expect(() => quizzes.attempts('nope')).toThrow(/not found/);
  });
});
