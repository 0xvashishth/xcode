import { describe, it, expect, vi } from 'vitest';
import { FORMSPREE_ENDPOINT, ContactError, sendContact, validateContact } from './formspree.js';

const valid = { name: 'Ada', email: 'ada@example.com', phone: '123', message: 'Hello there' };

describe('validateContact', () => {
  it('accepts a valid form', () => {
    expect(validateContact(valid)).toEqual({});
    expect(validateContact({ ...valid, phone: '' })).toEqual({});
  });

  it('reports every invalid field', () => {
    expect(validateContact({ name: ' ', email: 'nope', phone: 'x'.repeat(31), message: '' })).toEqual({
      name: 'Name is required',
      email: 'Email address is invalid',
      phone: 'Phone must be at most 30 characters',
      message: 'Message is required',
    });
    expect(validateContact({ ...valid, name: 'x'.repeat(81) }).name).toMatch(/at most 80/);
    expect(validateContact({ ...valid, email: '' }).email).toBe('Email is required');
    expect(validateContact({ ...valid, message: 'x'.repeat(2001) }).message).toMatch(/at most 2000/);
    expect(validateContact({})).toHaveProperty('name');
  });
});

describe('sendContact', () => {
  it('posts JSON to the Formspree endpoint', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, next: '/thanks' }) }));
    const result = await sendContact({ ...valid, name: ' Ada ' }, { fetchImpl });
    expect(result).toEqual({ ok: true, next: '/thanks' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(FORMSPREE_ENDPOINT);
    expect(FORMSPREE_ENDPOINT).toMatch(/^https:\/\/formspree\.io\/f\//);
    expect(init.method).toBe('POST');
    expect(init.headers.Accept).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ name: 'Ada', email: 'ada@example.com', number: '123', concern: 'Hello there' });
  });

  it('allows a custom endpoint and tolerates empty bodies', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new Error('no body'); } }));
    await expect(sendContact(valid, { endpoint: 'https://example.com/f', fetchImpl })).resolves.toEqual({ ok: true });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://example.com/f');
  });

  it('rejects invalid forms before sending', async () => {
    const fetchImpl = vi.fn();
    const error = await sendContact({ ...valid, email: 'bad' }, { fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(ContactError);
    expect(error.details).toEqual({ email: 'Email address is invalid' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps Formspree field errors back to the form', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 422,
      json: async () => ({ errors: [{ field: 'email', message: 'should be an email' }, { field: 'concern', message: 'too long' }, { field: 'number', message: 'odd' }, { message: 'general' }] }),
    }));
    const error = await sendContact(valid, { fetchImpl }).catch((e) => e);
    expect(error.details).toEqual({ email: 'should be an email', message: 'too long', phone: 'odd' });
    expect(error.message).toBe('should be an email, too long, odd, general');
  });

  it('produces generic messages for other failures', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ error: 'Server exploded' }) }));
    await expect(sendContact(valid, { fetchImpl })).rejects.toMatchObject({ message: 'Server exploded', details: undefined });
    const noBody = vi.fn(async () => ({ ok: false, status: 502, json: async () => null }));
    await expect(sendContact(valid, { fetchImpl: noBody })).rejects.toMatchObject({ message: 'Sending failed (502)' });
    const network = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(sendContact(valid, { fetchImpl: network })).rejects.toMatchObject({ message: /Could not reach/ });
  });
});
