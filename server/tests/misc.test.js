import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { HttpError, badGateway, badRequest, conflict, forbidden, gatewayTimeout, notFound, tooMany, unauthorized, unavailable, unprocessable } from '../src/errors.js';

describe('config', () => {
  it('uses sensible defaults', () => {
    const cfg = loadConfig({});
    expect(cfg.port).toBe(4000);
    expect(cfg.env).toBe('development');
    expect(cfg.dbPath.endsWith(path.join('data', 'xcode.db'))).toBe(true);
    expect(cfg.execTimeoutMs).toBe(5000);
    expect(cfg.execMaxOutput).toBe(65536);
    expect(cfg.maxCodeLength).toBe(65536);
    expect(cfg.tmpDir.endsWith('tmp')).toBe(true);
    expect(cfg.clientDist.endsWith(path.join('client', 'dist'))).toBe(true);
    expect(cfg).toMatchObject({ sessionTtlDays: 30, cookieSecure: false, authRateLimit: 30, maxWorkspacesPerUser: 50, maxFilesPerWorkspace: 200, maxFileSize: 262144, aiSecret: '', aiTimeoutMs: 60000, aiRateLimit: 60 });
  });

  it('reads overrides from the environment', () => {
    const cfg = loadConfig({
      NODE_ENV: 'test',
      PORT: '5005',
      DB_PATH: ':memory:',
      EXEC_TIMEOUT_MS: '100',
      EXEC_MAX_OUTPUT: '10',
      MAX_CODE_LENGTH: '20',
      EXEC_TMP_DIR: '/tmp/x',
      CLIENT_DIST: '/srv/dist',
      SESSION_TTL_DAYS: '7',
      COOKIE_SECURE: 'true',
      AUTH_RATE_LIMIT: '5',
      MAX_WORKSPACES_PER_USER: '2',
      MAX_FILES_PER_WORKSPACE: '3',
      MAX_FILE_SIZE: '100',
      AI_SECRET: 'shh',
      AI_TIMEOUT_MS: '5',
      AI_RATE_LIMIT: '2',
    });
    expect(cfg).toMatchObject({
      env: 'test',
      port: 5005,
      dbPath: ':memory:',
      execTimeoutMs: 100,
      execMaxOutput: 10,
      maxCodeLength: 20,
      tmpDir: '/tmp/x',
      clientDist: '/srv/dist',
      sessionTtlDays: 7,
      cookieSecure: true,
      authRateLimit: 5,
      maxWorkspacesPerUser: 2,
      maxFilesPerWorkspace: 3,
      maxFileSize: 100,
      aiSecret: 'shh',
      aiTimeoutMs: 5,
      aiRateLimit: 2,
    });
  });
});

describe('errors', () => {
  it('builds HttpErrors with status and details', () => {
    const err = new HttpError(418, 'teapot', { a: 1 });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('HttpError');
    expect(err.status).toBe(418);
    expect(err.details).toEqual({ a: 1 });
    expect(new HttpError(500, 'x')).not.toHaveProperty('details');
    expect(badRequest('b').status).toBe(400);
    expect(notFound().message).toBe('Not found');
    expect(notFound('gone').status).toBe(404);
    expect(unavailable('u').status).toBe(503);
    expect(unauthorized().status).toBe(401);
    expect(forbidden().status).toBe(403);
    expect(conflict('c').status).toBe(409);
    expect(unprocessable('u', { a: 1 })).toMatchObject({ status: 422, details: { a: 1 } });
    expect(tooMany().status).toBe(429);
    expect(badGateway('b').status).toBe(502);
    expect(gatewayTimeout().status).toBe(504);
  });
});
