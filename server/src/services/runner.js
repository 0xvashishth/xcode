import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { mkdtemp, rm, writeFile, mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { badRequest, unavailable, unprocessable } from '../errors.js';
import { LANGUAGES, describeLanguage, languageForPath, probeArgsFor } from './languages.js';
import { normalizeWorkspacePath, dirname, extension } from './paths.js';
import { scanWorkspace, describeViolations } from './importScanner.js';

export { LANGUAGES };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PYTHON_GUARD = path.resolve(__dirname, '..', 'sandbox', 'python_guard.py');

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

/** Flags that confine a Node.js program's file-system access to the workspace. */
export function nodePermissionFlags(wsDir, supported) {
  if (!supported) return [];
  return ['--permission', `--allow-fs-read=${wsDir}`, `--allow-fs-write=${wsDir}`];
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
 * @param {boolean}  [options.nodePermission] force the Node permission model on/off (auto-detected by default)
 * @param {boolean}  [options.probeRuntimes]  verify toolchains by running them once (default: only with the real locator)
 */
export function createRunner({
  tmpDir = path.join(process.cwd(), 'tmp'),
  timeoutMs = 5000,
  maxOutput = 65536,
  maxCodeLength = 65536,
  exec = execute,
  locate = findExecutable,
  nodePermission,
  probeRuntimes = locate === findExecutable,
} = {}) {
  const availability = new Map();
  let nodePermissionProbe = nodePermission === undefined ? null : Promise.resolve(Boolean(nodePermission));
  let runtimeProbe = null;

  /** Cheap check: are the binaries on PATH (or does the spec's own detector pass)? */
  function isLocated(languageId) {
    const spec = LANGUAGES[languageId];
    return Boolean(spec.detect ? spec.detect(locate) : spec.binaries.every((bin) => locate(bin) !== null));
  }

  /**
   * Availability of a language. Before `probeAll()` has run this reflects the
   * PATH lookup; afterwards it reflects whether the toolchain actually executes.
   */
  function isAvailable(languageId) {
    if (!availability.has(languageId)) availability.set(languageId, isLocated(languageId));
    return availability.get(languageId);
  }

  /** Run `<binary> --version` for every located binary of a language. */
  async function probeLanguage(languageId) {
    if (!isLocated(languageId)) return false;
    if (!probeRuntimes) return true;
    const spec = LANGUAGES[languageId];
    for (const binary of spec.binaries) {
      const result = await exec(binary, probeArgsFor(binary), { timeoutMs: 15000, maxOutput: 4096 });
      if (result.exitCode !== 0) return false;
    }
    return true;
  }

  /**
   * Verify every toolchain once (cached). Resolves to `{ languageId: boolean }`.
   * Runs and lints await this, so a stub binary never counts as "installed".
   */
  function probeAll() {
    if (!runtimeProbe) {
      runtimeProbe = Promise.all(
        Object.keys(LANGUAGES).map(async (id) => {
          const ok = await probeLanguage(id).catch(() => false);
          availability.set(id, ok);
          return [id, ok];
        }),
      ).then((entries) => Object.fromEntries(entries));
    }
    return runtimeProbe;
  }

  /**
   * Does the installed Node support `--permission` *and* can it run a script from a
   * directory allowed with `--allow-fs-read`? Probed once, lazily, by executing a real
   * file (a bare `-e 1` passes even on platforms where path resolution then breaks).
   */
  function supportsNodePermission() {
    if (!nodePermissionProbe) {
      nodePermissionProbe = (async () => {
        const probeDir = await realpath(await mkdtemp(path.join(await ensureTmpDir(), 'probe-')));
        try {
          const script = path.join(probeDir, 'probe.js');
          await writeFile(script, 'process.stdout.write("permission-ok")', { encoding: 'utf8', mode: 0o600 });
          const r = await exec('node', [...nodePermissionFlags(probeDir, true), script], { cwd: probeDir, timeoutMs: 10000 });
          return r.exitCode === 0 && r.stdout.includes('permission-ok');
        } finally {
          await rm(probeDir, { recursive: true, force: true });
        }
      })().catch(() => false);
    }
    return nodePermissionProbe;
  }

  /** Create the temp root (0700) and return its canonical path (macOS: /tmp -> /private/tmp). */
  async function ensureTmpDir() {
    await mkdir(tmpDir, { recursive: true, mode: 0o700 });
    return realpath(tmpDir);
  }

  function listLanguages() {
    return Object.values(LANGUAGES).map((spec) => describeLanguage(spec, isAvailable(spec.id)));
  }

  function requireLanguage(language) {
    if (typeof language !== 'string' || !LANGUAGES[language]) {
      throw badRequest(`Unsupported language "${language}". Supported: ${Object.keys(LANGUAGES).join(', ')}`);
    }
    return LANGUAGES[language];
  }

  function checkCode(code, { allowEmpty = false } = {}) {
    if (typeof code !== 'string' || (!allowEmpty && code.trim().length === 0)) {
      throw badRequest('"code" must be a non-empty string');
    }
    if (code.length > maxCodeLength) throw badRequest(`"code" exceeds the maximum size of ${maxCodeLength} bytes`);
  }

  /**
   * Write a workspace snapshot into a fresh, private (0700) directory.
   * Returns the spec context used by compile/run/lint commands.
   */
  async function materialize(spec, files, entry) {
    const root = await ensureTmpDir();
    // Canonical path: tools (Python's realpath, Node's permission model) see the same string we strip/allow.
    const workDir = await realpath(await mkdtemp(path.join(root, 'run-')));
    const wsDir = path.join(workDir, 'ws');
    const outDir = path.join(workDir, 'out');
    await mkdir(wsDir, { mode: 0o700 });
    await mkdir(outDir, { mode: 0o700 });

    const written = [];
    for (const file of files) {
      const rel = normalizeWorkspacePath(file.path);
      const abs = path.join(wsDir, rel);
      await mkdir(path.dirname(abs), { recursive: true, mode: 0o700 });
      await writeFile(abs, file.content, { encoding: 'utf8', mode: 0o600 });
      written.push(rel);
    }

    const entryRel = normalizeWorkspacePath(entry);
    const source = path.join(wsDir, entryRel);
    const exts = spec.sourceExtensions ?? [spec.extension];
    const sources = written
      .filter((rel) => exts.includes(extension(rel)))
      .filter((rel) => !spec.sameDirectoryOnly || dirname(rel) === dirname(entryRel))
      .map((rel) => path.join(wsDir, rel));
    if (!sources.includes(source)) sources.unshift(source);

    const ctx = {
      source,
      binary: path.join(workDir, 'program'),
      workDir,
      wsDir,
      outDir,
      tmpDir: root,
      sources,
      entryRel,
      pythonGuard: PYTHON_GUARD,
      nodeFlags: nodePermissionFlags(wsDir, await supportsNodePermission()),
    };
    const env = spec.env ? spec.env(ctx) : {};
    return { ctx, env, workDir, wsDir };
  }

  /**
   * Run a multi-file project. `files` is a workspace snapshot, `entry` the
   * file to execute. Imports are statically checked first; anything that
   * reaches outside the workspace is rejected with a 422.
   */
  async function runProject({ language, files, entry, stdin = '' }) {
    const resolvedLanguage = language ?? languageForPath(entry ?? '');
    const spec = requireLanguage(resolvedLanguage);
    await probeAll();
    if (!Array.isArray(files) || files.length === 0) throw badRequest('The workspace has no files to run');
    if (stdin !== undefined && typeof stdin !== 'string') throw badRequest('"stdin" must be a string');
    const entryRel = normalizeWorkspacePath(entry);
    const entryFile = files.find((f) => f.path === entryRel);
    if (!entryFile) throw badRequest(`Entry file "${entryRel}" does not exist in the workspace`);
    checkCode(entryFile.content);
    for (const f of files) checkCode(f.content, { allowEmpty: true });
    if (!isAvailable(spec.id)) throw unavailable(`The ${spec.label} runtime is not installed on this server`);

    const { violations } = scanWorkspace(files);
    if (violations.length > 0) {
      throw unprocessable(`Imports must stay inside your workspace:\n${describeViolations(violations)}`, { violations });
    }

    const started = Date.now();
    const { ctx, env, workDir, wsDir } = await materialize(spec, files, entryRel);
    try {
      if (spec.compile) {
        const [cmd, args] = spec.compile(ctx);
        const compiled = await exec(cmd, args, { cwd: wsDir, timeoutMs: Math.max(timeoutMs, 15000), maxOutput, env });
        if (compiled.exitCode !== 0) {
          return {
            language: spec.id,
            entry: entryRel,
            phase: 'compile',
            ok: false,
            stdout: stripPaths(compiled.stdout, wsDir),
            stderr: stripPaths(compiled.stderr, wsDir),
            exitCode: compiled.exitCode,
            timedOut: compiled.timedOut,
            truncated: compiled.truncated,
            durationMs: Date.now() - started,
          };
        }
      }

      const [cmd, args] = spec.run(ctx);
      const result = await exec(cmd, args, { cwd: wsDir, stdin, timeoutMs, maxOutput, env });
      return {
        language: spec.id,
        entry: entryRel,
        phase: 'run',
        ok: result.exitCode === 0 && !result.timedOut,
        stdout: result.stdout,
        stderr: stripPaths(
          result.timedOut
            ? `${result.stderr}\n[process killed: exceeded ${timeoutMs} ms time limit]`.trim()
            : result.stderr,
          wsDir,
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

  /** Single-file convenience used by the playground. */
  async function run({ language, code, stdin = '' }) {
    const spec = requireLanguage(language);
    checkCode(code);
    const filename = spec.filename ?? `main.${spec.extension}`;
    return runProject({ language: spec.id, files: [{ path: filename, content: code }], entry: filename, stdin });
  }

  /**
   * Syntax-check one file of a project without running it.
   * Returns `{ supported: false }` instead of failing when the toolchain is missing
   * or the language has no linter, so the editor can degrade gracefully.
   */
  async function lintProject({ language, files, path: target }) {
    const targetRel = normalizeWorkspacePath(target);
    const spec = requireLanguage(language ?? languageForPath(targetRel));
    if (!Array.isArray(files)) throw badRequest('"files" must be an array');
    const targetFile = files.find((f) => f.path === targetRel);
    if (!targetFile) throw badRequest(`File "${targetRel}" does not exist in the workspace`);
    for (const f of files) checkCode(f.content, { allowEmpty: true });
    await probeAll();

    const started = Date.now();
    const supported = Boolean(spec.lint) && isAvailable(spec.id);
    if (!supported || targetFile.content.trim().length === 0) {
      return { language: spec.id, path: targetRel, supported, diagnostics: [], durationMs: 0 };
    }

    const { ctx, env, workDir, wsDir } = await materialize(spec, files, targetRel);
    try {
      const [cmd, args] = spec.lint.command(ctx);
      const result = await exec(cmd, args, { cwd: wsDir, timeoutMs: Math.max(timeoutMs, 15000), maxOutput, env });
      const cleaned = { ...result, stdout: stripPaths(result.stdout, wsDir), stderr: stripPaths(result.stderr, wsDir) };
      let diagnostics = spec.lint.parse(cleaned).filter((d) => !d.file || d.file === targetRel || d.file === path.basename(targetRel));
      if (diagnostics.length === 0 && result.exitCode !== 0 && !result.timedOut && spec.lint.parse(cleaned).length === 0) {
        // The tool failed but we could not parse its output – surface it rather than hide it.
        diagnostics = [{ line: 1, column: 1, severity: 'error', message: (cleaned.stderr || cleaned.stdout).trim().split('\n')[0] || 'Syntax check failed', source: spec.id }];
      }
      return {
        language: spec.id,
        path: targetRel,
        supported: true,
        diagnostics: diagnostics.map(({ file: _file, ...d }) => d),
        timedOut: result.timedOut,
        durationMs: Date.now() - started,
      };
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  /** Single-file lint used by the playground. */
  async function lint({ language, code }) {
    const spec = requireLanguage(language);
    if (typeof code !== 'string') throw badRequest('"code" must be a string');
    checkCode(code, { allowEmpty: true });
    const filename = spec.filename ?? `main.${spec.extension}`;
    return lintProject({ language: spec.id, files: [{ path: filename, content: code }], path: filename });
  }

  return { run, runProject, lint, lintProject, listLanguages, isAvailable, probeAll, supportsNodePermission, languages: LANGUAGES };
}
