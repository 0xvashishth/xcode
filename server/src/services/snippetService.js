import { randomBytes } from 'node:crypto';
import { badRequest, notFound } from '../errors.js';
import { LANGUAGES } from './languages.js';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Short, URL-safe, unguessable id (e.g. "k3v9x2pq"). */
export function generateSnippetId(length = 8) {
  const bytes = randomBytes(length);
  let id = '';
  for (let i = 0; i < length; i += 1) id += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  return id;
}

export function createSnippetService(db, { maxCodeLength = 65536 } = {}) {
  const insert = db.prepare('INSERT INTO snippets (id, language, title, code, stdin) VALUES (?, ?, ?, ?, ?)');
  const byId = db.prepare('SELECT * FROM snippets WHERE id = ?');

  const map = (row) => ({
    id: row.id,
    language: row.language,
    title: row.title,
    code: row.code,
    stdin: row.stdin,
    createdAt: row.created_at,
  });

  return {
    create({ language, code, title = '', stdin = '' } = {}) {
      if (typeof language !== 'string' || !LANGUAGES[language]) throw badRequest('Unsupported language');
      if (typeof code !== 'string' || code.trim().length === 0) throw badRequest('"code" must be a non-empty string');
      if (code.length > maxCodeLength) throw badRequest(`"code" exceeds the maximum size of ${maxCodeLength} bytes`);
      if (typeof stdin !== 'string') throw badRequest('"stdin" must be a string');

      const safeTitle = String(title ?? '').trim().slice(0, 120);
      let id = generateSnippetId();
      while (byId.get(id)) id = generateSnippetId();
      insert.run(id, language, safeTitle, code, stdin);
      return map(byId.get(id));
    },
    get(id) {
      const row = byId.get(String(id));
      if (!row) throw notFound(`Snippet "${id}" not found`);
      return map(row);
    },
  };
}
