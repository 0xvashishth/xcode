/**
 * CLI entry used by `make db-reset` / `npm run seed`:
 * creates the database file (if needed) and inserts any missing default quizzes.
 */
import { config } from '../config.js';
import { createDatabase } from './connection.js';
import { seedQuizzes } from './seed.js';

const db = createDatabase(config.dbPath, { seed: false });
const result = seedQuizzes(db);
console.log(`Seeded ${result.inserted} quiz(zes), skipped ${result.skipped} existing (${config.dbPath})`);
db.close();
