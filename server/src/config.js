import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Build the runtime configuration from environment variables.
 * Exposed as a function so tests can exercise different env combinations.
 */
export function loadConfig(env = process.env) {
  const root = path.resolve(__dirname, '..');
  return {
    env: env.NODE_ENV ?? 'development',
    port: Number.parseInt(env.PORT ?? '4000', 10),
    dbPath: env.DB_PATH ?? path.join(root, 'data', 'xcode.db'),
    execTimeoutMs: Number.parseInt(env.EXEC_TIMEOUT_MS ?? '5000', 10),
    execMaxOutput: Number.parseInt(env.EXEC_MAX_OUTPUT ?? '65536', 10),
    maxCodeLength: Number.parseInt(env.MAX_CODE_LENGTH ?? '65536', 10),
    tmpDir: env.EXEC_TMP_DIR ?? path.join(root, 'tmp'),
    clientDist: env.CLIENT_DIST ?? path.resolve(root, '..', 'client', 'dist'),
  };
}

export const config = loadConfig();
