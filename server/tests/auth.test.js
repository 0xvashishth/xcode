import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createDatabase } from '../src/db/connection.js';
import { createAuthService, hashPassword, hashToken, validateCredentials, verifyPassword } from '../src/services/authService.js';
import { createRateLimiter, parseCookies, setSessionCookie, tokenFromRequest } from '../src/middleware/auth.js';
import { testApp, signupAgent } from './helpers.js';

const creds = { username: 'ada', email: 'Ada@Example.com', password: 'password123' };

describe('password & token helpers', () => {
  it('hashes and verifies passwords with scrypt', () => {
    const hash = hashPassword('secret-pass');
    expect(hash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(verifyPassword('secret-pass', hash)).toBe(true);
    expect(verifyPassword('wrong', hash)).toBe(false);
    expect(verifyPassword('x', 'garbage')).toBe(false);
    expect(hashPassword('a', 'abcd')).toBe(hashPassword('a', 'abcd'));
    expect(hashToken('t')).toHaveLength(64);
  });

  it('validates credentials', () => {
    expect(validateCredentials(creds)).toEqual({ username: 'ada', email: 'ada@example.com', password: 'password123' });
    expect(() => validateCredentials({})).toThrow(/Validation/);
    try {
      validateCredentials({ username: 'a!', email: 'nope', password: 'short' });
    } catch (error) {
      expect(error.details).toEqual({
        username: 'Username must be 3-24 characters: letters, digits and underscores',
        email: 'Enter a valid email address',
        password: 'Password must be at least 8 characters',
      });
    }
    try {
      validateCredentials({ ...creds, password: 'x'.repeat(129) });
    } catch (error) {
      expect(error.details.password).toMatch(/at most 128/);
    }
    expect(validateCredentials({ email: creds.email, password: creds.password }, { requireUsername: false }).username).toBe('');
  });
});

describe('authService', () => {
  let auth;
  let clock;
  beforeEach(() => {
    clock = Date.parse('2024-01-01T00:00:00Z');
    auth = createAuthService(createDatabase(':memory:', { seed: false }), { sessionTtlDays: 1, now: () => clock });
  });

  it('signs up, logs in and resolves sessions', () => {
    const { user, token, expiresAt } = auth.signup(creds);
    expect(user).toMatchObject({ id: 1, username: 'ada', email: 'ada@example.com' });
    expect(expiresAt).toBe('2024-01-02T00:00:00.000Z');
    expect(auth.authenticate(token)).toMatchObject({ id: 1, username: 'ada' });
    expect(auth.authenticate('nope')).toBeNull();
    expect(auth.authenticate(null)).toBeNull();
    const login = auth.login({ email: 'ADA@example.com', password: creds.password });
    expect(login.user.id).toBe(1);
    expect(auth.getUser(1).username).toBe('ada');
    expect(auth.getUser(99)).toBeNull();
  });

  it('rejects duplicates and bad credentials', () => {
    auth.signup(creds);
    expect(() => auth.signup(creds)).toThrow(/email already exists/);
    expect(() => auth.signup({ ...creds, email: 'other@example.com' })).toThrow(/username is already taken/);
    expect(() => auth.login({ email: creds.email, password: 'wrong-password' })).toThrow(/Incorrect/);
    expect(() => auth.login({ email: 'ghost@example.com', password: 'whatever1' })).toThrow(/Incorrect/);
  });

  it('expires and revokes sessions', () => {
    const { token } = auth.signup(creds);
    clock += 2 * 86_400_000;
    expect(auth.authenticate(token)).toBeNull();
    const second = auth.login({ email: creds.email, password: creds.password });
    auth.logout(second.token);
    expect(auth.authenticate(second.token)).toBeNull();
    auth.logout(undefined);
    const third = auth.login({ email: creds.email, password: creds.password });
    const fourth = auth.login({ email: creds.email, password: creds.password });
    auth.logoutEverywhere(1);
    expect(auth.authenticate(third.token)).toBeNull();
    expect(auth.authenticate(fourth.token)).toBeNull();
    auth.login({ email: creds.email, password: creds.password });
    clock += 5 * 86_400_000;
    expect(auth.purgeExpired()).toBe(1);
  });
});

describe('auth middleware helpers', () => {
  it('parses cookies and extracts tokens', () => {
    expect(parseCookies('a=1; xcode_session=abc%20d; bad; =x')).toEqual({ a: '1', xcode_session: 'abc d' });
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('k=%E0%A4%A')).toEqual({ k: '%E0%A4%A' });
    expect(tokenFromRequest({ headers: { authorization: 'Bearer tok' } })).toBe('tok');
    expect(tokenFromRequest({ headers: { cookie: 'xcode_session=c' } })).toBe('c');
    expect(tokenFromRequest({ headers: {} })).toBeNull();
    const headers = [];
    setSessionCookie({ append: (k, v) => headers.push(v) }, 't', '2030-01-01T00:00:00Z', { secure: true });
    expect(headers[0]).toMatch(/^xcode_session=t; Path=\/; HttpOnly; SameSite=Lax; Expires=.*; Secure$/);
  });

  it('rate limits per ip within a window', () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
    const call = (ip) => {
      let err;
      limiter({ ip, headers: {} }, { set: () => {} }, (e) => (err = e));
      return err;
    };
    expect(call('1')).toBeUndefined();
    expect(call('1')).toBeUndefined();
    expect(call('1')?.status).toBe(429);
    expect(call('2')).toBeUndefined();
    now = 1001;
    expect(call('1')).toBeUndefined();
    limiter.reset();
    expect(call('1')).toBeUndefined();
    expect(call(undefined)).toBeUndefined();
    const perUser = createRateLimiter({ limit: 1, keyFn: (req) => `user:${req.user.id}` });
    let err;
    perUser({ user: { id: 1 } }, { set: () => {} }, (e) => (err = e));
    perUser({ user: { id: 1 } }, { set: () => {} }, (e) => (err = e));
    expect(err?.status).toBe(429);
  });
});

describe('auth API', () => {
  let app;
  beforeEach(() => {
    ({ app } = testApp());
  });

  it('signs up, returns the user and sets an httpOnly cookie', async () => {
    const res = await request(app).post('/api/auth/signup').send(creds);
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ username: 'ada', email: 'ada@example.com' });
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.headers['set-cookie'][0]).toMatch(/^xcode_session=.+; Path=\/; HttpOnly; SameSite=Lax/);
    expect(res.headers['set-cookie'][0]).not.toMatch(/Secure/);
  });

  it('supports cookie and bearer sessions, login, me and logout', async () => {
    const { agent, token } = await signupAgent(app);
    expect((await agent.get('/api/auth/me')).body.user.username).toBe('ada');
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).body.user.username).toBe('ada');
    expect((await request(app).get('/api/auth/me')).body.user).toBeNull();

    const bad = await request(app).post('/api/auth/login').send({ email: 'ada@example.com', password: 'wrong-password' });
    expect(bad.status).toBe(401);
    const ok = await request(app).post('/api/auth/login').send({ email: 'ada@example.com', password: 'password123' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();

    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect(out.headers['set-cookie'][0]).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await agent.get('/api/auth/me')).body.user).toBeNull();
    expect((await request(app).post('/api/auth/logout')).status).toBe(200);
  });

  it('validates signups and rejects duplicates', async () => {
    const res = await request(app).post('/api/auth/signup').send({ email: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.details.username).toBeTruthy();
    await request(app).post('/api/auth/signup').send(creds);
    expect((await request(app).post('/api/auth/signup').send(creds)).status).toBe(409);
  });

  it('logs out everywhere', async () => {
    const { agent } = await signupAgent(app);
    const other = await request(app).post('/api/auth/login').send({ email: 'ada@example.com', password: 'password123' });
    expect((await agent.post('/api/auth/logout-all')).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${other.body.token}`)).body.user).toBeNull();
    expect((await request(app).post('/api/auth/logout-all')).status).toBe(401);
  });

  it('rate limits credential endpoints', async () => {
    const { app: limited } = testApp({ config: { authRateLimit: 2 } });
    await request(limited).post('/api/auth/login').send({ email: 'a@b.co', password: 'password123' });
    await request(limited).post('/api/auth/login').send({ email: 'a@b.co', password: 'password123' });
    const res = await request(limited).post('/api/auth/login').send({ email: 'a@b.co', password: 'password123' });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeTruthy();
  });

  it('sets the Secure flag when configured', async () => {
    const { app: secure } = testApp({ config: { cookieSecure: true } });
    const res = await request(secure).post('/api/auth/signup').send(creds);
    expect(res.headers['set-cookie'][0]).toMatch(/Secure/);
  });
});
