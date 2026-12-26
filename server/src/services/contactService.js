import { badRequest, notFound } from '../errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 80, email: 120, phone: 30, message: 2000 };

/** Validate and normalise a contact payload. Throws HttpError(400) with field details. */
export function validateContact(payload = {}) {
  const errors = {};
  const name = String(payload.name ?? '').trim();
  const email = String(payload.email ?? '').trim();
  const phone = String(payload.phone ?? '').trim();
  const message = String(payload.message ?? '').trim();

  if (!name) errors.name = 'Name is required';
  else if (name.length > LIMITS.name) errors.name = `Name must be at most ${LIMITS.name} characters`;

  if (!email) errors.email = 'Email is required';
  else if (!EMAIL_RE.test(email) || email.length > LIMITS.email) errors.email = 'Email address is invalid';

  if (phone.length > LIMITS.phone) errors.phone = `Phone must be at most ${LIMITS.phone} characters`;

  if (!message) errors.message = 'Message is required';
  else if (message.length > LIMITS.message) errors.message = `Message must be at most ${LIMITS.message} characters`;

  if (Object.keys(errors).length > 0) throw badRequest('Validation failed', errors);
  return { name, email, phone, message };
}

export function createContactService(db) {
  const insert = db.prepare('INSERT INTO contact_messages (name, email, phone, message) VALUES (?, ?, ?, ?)');
  const byId = db.prepare('SELECT * FROM contact_messages WHERE id = ?');
  const list = db.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC, id DESC LIMIT ?');

  const map = (row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    message: row.message,
    createdAt: row.created_at,
  });

  return {
    create(payload) {
      const data = validateContact(payload);
      const { lastInsertRowid } = insert.run(data.name, data.email, data.phone, data.message);
      return map(byId.get(lastInsertRowid));
    },
    get(id) {
      const row = byId.get(id);
      if (!row) throw notFound(`Message ${id} not found`);
      return map(row);
    },
    list(limit = 50) {
      const safe = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 200);
      return list.all(safe).map(map);
    },
  };
}
