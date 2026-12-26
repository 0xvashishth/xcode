import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { badRequest, unavailable } from '../errors.js';
import { LANGUAGES, describeLanguage } from './languages.js';

export { LANGUAGES };

/** Locate an executable on PATH. Returns the full path or null. */
export function findExecutable(name, pathEnv = process.env.PATH ?? '') {
  for (const dir of pathEnv.split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* not here, keep looking */
    }
  }
  return null;
}

/**
 * Spawn a process with a hard timeout and bounded output capture.
 * Never rejects for process-level failures; returns a result object instead.
 */
export function execute(command, args, { cwd, stdin = '', timeoutMs = 5000, maxOutput = 65536, env = {} } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: { ...sandboxEnv(), ...env } });

    const finish = (exitCode, signal, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: error ? `${stderr}${error.message}` : stderr,
        exitCode,
        signal: signal ?? null,
        timedOut,
        truncated,
        durationMs: Date.now() - started,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    const collect = (target) => (chunk) => {
      const current = target === 'stdout' ? stdout : stderr;
      if (current.length >= maxOutput) {
        truncated = true;
        return;
      }
      const next = current + chunk.toString();
      const bounded = next.length > maxOutput ? next.slice(0, maxOutput) : next;
      if (bounded.length < next.length) truncated = true;
      if (target === 'stdout') stdout = bounded;
      else stderr = bounded;
    };

    child.stdout.on('data', collect('stdout'));
    child.stderr.on('data', collect('stderr'));
    child.on('error', (error) => finish(null, null, error));
    child.on('close', (code, signal) => finish(code, signal));

    child.stdin.on('error', () => {
      /* program may exit before reading stdin; ignore EPIPE */
    });
    child.stdin.end(stdin);
  });
}

/** Replace the temporary working directory in diagnostics so users only see "main.c". */
export function stripPaths(text, workDir) {
  if (!text || !workDir) return text;
  return text.split(`${workDir}${path.sep}`).join('');
}

function sandboxEnv() {
  return {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '/tmp',
    LANG: 'C.UTF-8',
    PYTHONDONTWRITEBYTECODE: '1',
    NODE_OPTIONS: '',
  };
}

/**
 * Create a code runner bound to a configuration.
 * @param {object} options
 * @param {string} options.tmpDir          directory for per-run work dirs
 * @param {number} [options.timeoutMs]     max run time
 * @param {number} [options.maxOutput]     max captured bytes per stream
 * @param {number} [options.maxCodeLength] max source size accepted
 * @param {Function} [options.exec]        injectable executor (tests)
 * @param {Function} [options.locate]      injectable executable locator (tests)
 */
export function createRunner({
  tmpDir = path.join(process.cwd(), 'tmp'),
  timeoutMs = 5000,
  maxOutput = 65536,
  maxCodeLength = 65536,
  exec = execute,
  locate = findExecutable,
} = {}) {
  const availability = new Map();

  function isAvailable(languageId) {
    if (!availability.has(languageId)) {
      const spec = LANGUAGES[languageId];
      const available = spec.detect ? spec.detect(locate) : spec.binaries.every((bin) => locate(bin) !== null);
      availability.set(languageId, Boolean(available));
    }
    return availability.get(languageId);
  }

  function listLanguages() {
    return Object.values(LANGUAGES).map((spec) => describeLanguage(spec, isAvailable(spec.id)));
  }

  function validate({ language, code, stdin }) {
    if (typeof language !== 'string' || !LANGUAGES[language]) {
      throw badRequest(`Unsupported language "${language}". Supported: ${Object.keys(LANGUAGES).join(', ')}`);
    }
    if (typeof code !== 'string' || code.trim().length === 0) {
      throw badRequest('"code" must be a non-empty string');
    }
    if (code.length > maxCodeLength) {
      throw badRequest(`"code" exceeds the maximum size of ${maxCodeLength} bytes`);
    }
    if (stdin !== undefined && typeof stdin !== 'string') {
      throw badRequest('"stdin" must be a string');
    }
    if (!isAvailable(language)) {
      throw unavailable(`The ${LANGUAGES[language].label} runtime is not installed on this server`);
    }
  }

  /** Create a work dir with the source file written; returns a context for the spec callbacks. */
  async function prepare(spec, code) {
    await mkdir(tmpDir, { recursive: true });
    const workDir = await mkdtemp(path.join(tmpDir, 'run-'));
    const source = path.join(workDir, spec.filename ?? `main.${spec.extension}`);
    await writeFile(source, code, 'utf8');
    const ctx = { source, binary: path.join(workDir, 'program'), workDir, tmpDir };
    const env = spec.env ? spec.env(ctx) : {};
    return { ctx, env, workDir };
  }

  async function run({ language, code, stdin = '' }) {
    validate({ language, code, stdin });
    const spec = LANGUAGES[language];
    const started = Date.now();
    const { ctx, env, workDir } = await prepare(spec, code);

    try {
      if (spec.compile) {
        const [cmd, args] = spec.compile(ctx);
        const compiled = await exec(cmd, args, { cwd: workDir, timeoutMs: Math.max(timeoutMs, 15000), maxOutput, env });
        if (compiled.exitCode !== 0) {
          return {
            language,
            phase: 'compile',
            ok: false,
            stdout: stripPaths(compiled.stdout, workDir),
            stderr: stripPaths(compiled.stderr, workDir),
            exitCode: compiled.exitCode,
            timedOut: compiled.timedOut,
            truncated: compiled.truncated,
            durationMs: Date.now() - started,
          };
        }
      }

      const [cmd, args] = spec.run(ctx);
      const result = await exec(cmd, args, { cwd: workDir, stdin, timeoutMs, maxOutput, env });
      return {
        language,
        phase: 'run',
        ok: result.exitCode === 0 && !result.timedOut,
        stdout: result.stdout,
        stderr: stripPaths(
          result.timedOut
            ? `${result.stderr}\n[process killed: exceeded ${timeoutMs} ms time limit]`.trim()
            : result.stderr,
          workDir,
        ),
        exitCode: result.exitCode,
        timedOut: result.timedOut,
        truncated: result.truncated,
        durationMs: Date.now() - started,
      };
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  /**
   * Syntax-check a program without running it.
   * Returns `{ supported: false }` instead of failing when the toolchain is missing
   * or the language has no linter, so the editor can degrade gracefully.
   */
  async function lint({ language, code }) {
    if (typeof language !== 'string' || !LANGUAGES[language]) {
      throw badRequest(`Unsupported language "${language}"`);
    }
    if (typeof code !== 'string') throw badRequest('"code" must be a string');
    if (code.length > maxCodeLength) throw badRequest(`"code" exceeds the maximum size of ${maxCodeLength} bytes`);

    const spec = LANGUAGES[language];
    const started = Date.now();
    if (!spec.lint || !isAvailable(language) || code.trim().length === 0) {
      return { language, supported: Boolean(spec.lint) && isAvailable(language), diagnostics: [], durationMs: 0 };
    }

    const { ctx, env, workDir } = await prepare(spec, code);
    try {
      const [cmd, args] = spec.lint.command(ctx);
      const result = await exec(cmd, args, { cwd: workDir, timeoutMs: Math.max(timeoutMs, 15000), maxOutput, env });
      const cleaned = { ...result, stdout: stripPaths(result.stdout, workDir), stderr: stripPaths(result.stderr, workDir) };
      let diagnostics = spec.lint.parse(cleaned);
      if (diagnostics.length === 0 && result.exitCode !== 0 && !result.timedOut) {
        // The tool failed but we could not parse its output – surface it rather than hide it.
        diagnostics = [{ line: 1, column: 1, severity: 'error', message: (cleaned.stderr || cleaned.stdout).trim().split('\n')[0] || 'Syntax check failed', source: spec.id }];
      }
      return { language, supported: true, diagnostics, timedOut: result.timedOut, durationMs: Date.now() - started };
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  return { run, lint, listLanguages, isAvailable, languages: LANGUAGES };
}
