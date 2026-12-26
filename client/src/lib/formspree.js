/**
 * Contact form delivery via Formspree (https://formspree.io), as in the original
 * project. The endpoint can be overridden with VITE_FORMSPREE_ENDPOINT.
 */
export const FORMSPREE_ENDPOINT = import.meta.env.VITE_FORMSPREE_ENDPOINT ?? 'https://formspree.io/f/xnqldlgp';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Client-side validation mirroring what Formspree requires. Returns a field → message map. */
export function validateContact({ name = '', email = '', phone = '', message = '' }) {
  const errors = {};
  if (!name.trim()) errors.name = 'Name is required';
  else if (name.trim().length > 80) errors.name = 'Name must be at most 80 characters';
  if (!email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_RE.test(email.trim())) errors.email = 'Email address is invalid';
  if (phone.trim().length > 30) errors.phone = 'Phone must be at most 30 characters';
  if (!message.trim()) errors.message = 'Message is required';
  else if (message.trim().length > 2000) errors.message = 'Message must be at most 2000 characters';
  return errors;
}

export class ContactError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'ContactError';
    this.details = details;
  }
}

/** Submit the form to Formspree. Resolves on success, rejects with ContactError otherwise. */
export async function sendContact(form, { endpoint = FORMSPREE_ENDPOINT, fetchImpl = fetch } = {}) {
  const errors = validateContact(form);
  if (Object.keys(errors).length > 0) throw new ContactError('Please fix the highlighted fields', errors);

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name: form.name.trim(),
        email: form.email.trim(),
        number: form.phone.trim(),
        concern: form.message.trim(),
      }),
    });
  } catch {
    throw new ContactError('Could not reach the contact service. Please check your connection and try again.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const details = {};
    for (const err of data?.errors ?? []) {
      if (err.field) details[err.field === 'number' ? 'phone' : err.field === 'concern' ? 'message' : err.field] = err.message;
    }
    const message = data?.errors?.map((e) => e.message).join(', ') || data?.error || `Sending failed (${response.status})`;
    throw new ContactError(message, Object.keys(details).length ? details : undefined);
  }
  return data ?? { ok: true };
}
