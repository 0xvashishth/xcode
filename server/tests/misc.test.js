import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { HttpError, badRequest, notFound, unavailable } from '../src/errors.js';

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
  });
});
