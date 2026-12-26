import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from './schema.js';
import { seedQuizzes } from './seed.js';

/**
 * Open (or create) a SQLite database, apply the schema and seed default data.
 *
 * Uses Node's built-in `node:sqlite` module (Node >= 22.13) so the project has
 * no native dependencies to compile – it runs anywhere Node runs.
 *
 * @param {string} dbPath  file path or ':memory:'
 * @param {{ seed?: boolean }} options
 * @returns {DatabaseSync}
 */
export function createDatabase(dbPath = ':memory:', { seed = true } = {}) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  if (seed) seedQuizzes(db);
  return db;
}
