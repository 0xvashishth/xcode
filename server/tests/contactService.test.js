import { describe, it, expect, beforeEach } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import { createContactService, validateContact } from '../src/services/contactService.js';

const valid = { name: 'Ada', email: 'ada@example.com', phone: '+1 555', message: 'Hello there' };

describe('validateContact', () => {
  it('normalises a valid payload', () => {
    expect(validateContact({ ...valid, name: '  Ada ' })).toEqual(valid);
  });

  it('treats phone as optional', () => {
    expect(validateContact({ ...valid, phone: undefined }).phone).toBe('');
  });

  it('collects field errors', () => {
    try {
      validateContact({ email: 'bad', phone: 'x'.repeat(31) });
      throw new Error('should have thrown');
    } catch (error) {
      expect(error.status).toBe(400);
      expect(error.details).toEqual({
        name: 'Name is required',
        email: 'Email address is invalid',
        phone: 'Phone must be at most 30 characters',
        message: 'Message is required',
      });
    }
  });

  it('enforces maximum lengths', () => {
    expect(() => validateContact({ ...valid, name: 'x'.repeat(81) })).toThrow();
    expect(() => validateContact({ ...valid, message: 'x'.repeat(2001) })).toThrow();
    expect(() => validateContact({ ...valid, email: `${'x'.repeat(120)}@a.io` })).toThrow();
    expect(() => validateContact({ ...valid, email: '' })).toThrow();
    expect(() => validateContact(undefined)).toThrow();
  });
});

describe('contactService', () => {
  let contact;
  beforeEach(() => {
    contact = createContactService(createDatabase(':memory:', { seed: false }));
  });

  it('stores and retrieves messages', () => {
    const created = contact.create(valid);
    expect(created).toMatchObject({ id: 1, ...valid });
    expect(created.createdAt).toBeTruthy();
    expect(contact.get(1)).toEqual(created);
  });

  it('lists newest first with a bounded limit', () => {
    contact.create({ ...valid, name: 'one' });
    contact.create({ ...valid, name: 'two' });
    contact.create({ ...valid, name: 'three' });
    const all = contact.list();
    expect(all.length).toBe(3);
    expect(all[0].id).toBe(3);
    expect(contact.list(2).length).toBe(2);
    expect(contact.list('nope').length).toBe(3);
    expect(contact.list(-5).length).toBe(1);
  });

  it('throws 404 for unknown messages', () => {
    expect(() => contact.get(99)).toThrow(/not found/);
  });
});
