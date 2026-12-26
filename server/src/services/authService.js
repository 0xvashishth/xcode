import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { badRequest, conflict, unauthorized } from '../errors.js';

const USERNAME_RE = /^[A-Za-z0-9_]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, stored) {
  const [scheme, salt, hash] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

export function validateCredentials({ username, email, password }, { requireUsername = true } = {}) {
  const errors = {};
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  const cleanUsername = String(username ?? '').trim();
  if (requireUsername && !USERNAME_RE.test(cleanUsername)) {
    errors.username = 'Username must be 3-24 characters: letters, digits and underscores';
  }
  if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 120) errors.email = 'Enter a valid email address';
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    errors.password = `Password must be at least ${MIN_PASSWORD} characters`;
  } else if (password.length > MAX_PASSWORD) {
    errors.password = `Password must be at most ${MAX_PASSWORD} characters`;
  }
  if (Object.keys(errors).length > 0) throw badRequest('Validation failed', errors);
  return { username: cleanUsername, email: cleanEmail, password };
}

const mapUser = (row) => ({ id: row.id, username: row.username, email: row.email, createdAt: row.created_at });

export function createAuthService(db, { sessionTtlDays = 30, now = () => Date.now() } = {}) {
  const insertUser = db.prepare('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)');
  const userByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const userByName = db.prepare('SELECT * FROM users WHERE username = ?');
  const userById = db.prepare('SELECT * FROM users WHERE id = ?');
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
  const sessionByHash = db.prepare('SELECT s.*, u.username, u.email, u.created_at AS user_created_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const deleteExpired = db.prepare('DELETE FROM sessions WHERE expires_at < ?');
  const deleteUserSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');

  function createSession(userId) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now() + sessionTtlDays * 86_400_000).toISOString();
    insertSession.run(hashToken(token), userId, expiresAt);
    return { token, expiresAt };
  }

  return {
    signup(payload) {
      const { username, email, password } = validateCredentials(payload);
      if (userByEmail.get(email)) throw conflict('An account with this email already exists');
      if (userByName.get(username)) throw conflict('This username is already taken');
      const { lastInsertRowid } = insertUser.run(username, email, hashPassword(password));
      const user = mapUser(userById.get(lastInsertRowid));
      return { user, ...createSession(user.id) };
    },

    login(payload) {
      const { email, password } = validateCredentials(payload, { requireUsername: false });
      const row = userByEmail.get(email);
      // Always run the hash comparison so timing does not reveal whether the email exists.
      const ok = row ? verifyPassword(password, row.password_hash) : (verifyPassword(password, hashPassword('x')), false);
      if (!ok) throw unauthorized('Incorrect email or password');
      const user = mapUser(row);
      return { user, ...createSession(user.id) };
    },

    /** Resolve a session token to a user, or null when missing/expired. */
    authenticate(token) {
      if (!token) return null;
      const row = sessionByHash.get(hashToken(token));
      if (!row) return null;
      if (new Date(row.expires_at).getTime() <= now()) {
        deleteSession.run(row.token_hash);
        return null;
      }
      return { id: row.user_id, username: row.username, email: row.email, createdAt: row.user_created_at };
    },

    logout(token) {
      if (token) deleteSession.run(hashToken(token));
    },

    logoutEverywhere(userId) {
      deleteUserSessions.run(userId);
    },

    purgeExpired() {
      return deleteExpired.run(new Date(now()).toISOString()).changes;
    },

    getUser(id) {
      const row = userById.get(id);
      return row ? mapUser(row) : null;
    },
  };
}
