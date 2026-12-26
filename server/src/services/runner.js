import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { badRequest, unavailable } from '../errors.js';

/**
 * Supported languages. `compile` (optional) and `run` return [command, args].
 * `binary` is the executable that must exist on PATH for the language to be
 * reported as available.
 */
export const LANGUAGES = {
  c: {
    id: 'c',
    label: 'C',
    extension: 'c',
    binary: 'gcc',
    compile: (src, out) => ['gcc', [src, '-O1', '-std=c11', '-o', out, '-lm']],
    run: (_src, out) => [out, []],
  },
  cpp: {
    id: 'cpp',
    label: 'C++',
    extension: 'cpp',
    binary: 'g++',
    compile: (src, out) => ['g++', [src, '-O1', '-std=c++17', '-o', out]],
    run: (_src, out) => [out, []],
  },
  python: {
    id: 'python',
    label: 'Python',
    extension: 'py',
    binary: 'python3',
    run: (src) => ['python3', ['-u', src]],
  },
  javascript: {
    id: 'javascript',
    label: 'Node.js',
    extension: 'js',
    binary: 'node',
    run: (src) => ['node', [src]],
  },
  php: {
    id: 'php',
    label: 'PHP',
    extension: 'php',
    binary: 'php',
    run: (src) => ['php', [src]],
  },
};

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
export function execute(command, args, { cwd, stdin = '', timeoutMs = 5000, maxOutput = 65536 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: sandboxEnv() });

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
  tmpDir,
  timeoutMs = 5000,
  maxOutput = 65536,
  maxCodeLength = 65536,
  exec = execute,
  locate = findExecutable,
} = {}) {
  const availability = new Map();

  function isAvailable(languageId) {
    if (!availability.has(languageId)) {
      availability.set(languageId, locate(LANGUAGES[languageId].binary) !== null);
    }
    return availability.get(languageId);
  }

  function listLanguages() {
    return Object.values(LANGUAGES).map((language) => ({
      id: language.id,
      label: language.label,
      extension: language.extension,
      compiled: typeof language.compile === 'function',
      available: isAvailable(language.id),
    }));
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

  async function run({ language, code, stdin = '' }) {
    validate({ language, code, stdin });
    const spec = LANGUAGES[language];
    await mkdir(tmpDir, { recursive: true });
    const workDir = await mkdtemp(path.join(tmpDir, 'run-'));
    const source = path.join(workDir, `main.${spec.extension}`);
    const binary = path.join(workDir, 'program');
    const started = Date.now();

    try {
      await writeFile(source, code, 'utf8');

      if (spec.compile) {
        const [cmd, args] = spec.compile(source, binary);
        const compiled = await exec(cmd, args, { cwd: workDir, timeoutMs: Math.max(timeoutMs, 15000), maxOutput });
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

      const [cmd, args] = spec.run(source, binary);
      const result = await exec(cmd, args, { cwd: workDir, stdin, timeoutMs, maxOutput });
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

  return { run, listLanguages, isAvailable, languages: LANGUAGES };
}
