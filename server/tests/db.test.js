import { describe, it, expect } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import { seedQuizzes } from '../src/db/seed.js';
import { QUIZZES } from '../src/data/quizzes.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('database', () => {
  it('creates the schema and seeds the default quizzes', () => {
    const db = createDatabase(':memory:');
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((r) => r.name)
      .sort();
    expect(tables).toEqual(['ai_settings', 'app_secrets', 'attempts', 'collab_docs', 'executions', 'files', 'questions', 'quizzes', 'sessions', 'share_links', 'snippets', 'users', 'workspace_shares', 'workspaces']);
    expect(db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n).toBe(QUIZZES.length);
    const totalQuestions = QUIZZES.reduce((sum, q) => sum + q.questions.length, 0);
    expect(db.prepare('SELECT COUNT(*) AS n FROM questions').get().n).toBe(totalQuestions);
    db.close();
  });

  it('seeding is idempotent', () => {
    const db = createDatabase(':memory:', { seed: false });
    expect(db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n).toBe(0);
    const first = seedQuizzes(db);
    expect(first).toEqual({ inserted: QUIZZES.length, skipped: 0 });
    const second = seedQuizzes(db);
    expect(second).toEqual({ inserted: 0, skipped: QUIZZES.length });
    expect(db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n).toBe(QUIZZES.length);
    db.close();
  });

  it('applies defaults for optional quiz fields', () => {
    const db = createDatabase(':memory:', { seed: false });
    seedQuizzes(db, [{ slug: 'x', title: 'X', questions: [{ text: 'q', choices: ['a', 'b'], answer: 'a' }] }]);
    const row = db.prepare('SELECT * FROM quizzes WHERE slug = ?').get('x');
    expect(row.description).toBe('');
    expect(row.icon).toBe('');
    expect(row.accent).toBe('#ff3cf0');
    db.close();
  });

  it('creates the parent directory for file databases', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xcode-db-'));
    const file = path.join(dir, 'nested', 'test.db');
    const db = createDatabase(file);
    expect(fs.existsSync(file)).toBe(true);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('every seeded answer is one of the listed choices', () => {
    for (const quiz of QUIZZES) {
      for (const question of quiz.questions) {
        expect(question.choices, `${quiz.slug}: ${question.text}`).toContain(question.answer);
        expect(new Set(question.choices).size).toBe(question.choices.length);
      }
    }
  });
});

describe('transaction', () => {
  it('commits on success and rolls back on failure', async () => {
    const { transaction } = await import('../src/db/transaction.js');
    const db = createDatabase(':memory:', { seed: false });
    const insert = db.prepare("INSERT INTO quizzes (slug, title) VALUES (?, 'T')");
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n;

    expect(transaction(db, () => insert.run('a').changes)).toBe(1);
    expect(count()).toBe(1);

    expect(() =>
      transaction(db, () => {
        insert.run('b');
        throw new Error('abort');
      }),
    ).toThrow('abort');
    expect(count()).toBe(1);
    // the connection is usable again after a rollback
    insert.run('c');
    expect(count()).toBe(2);
    db.close();
  });
});
