import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LANGUAGES, createRunner, execute, findExecutable, nodePermissionFlags, stripPaths } from '../src/services/runner.js';
import { TEMPLATES } from '../src/data/templates.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xcode-runner-'));

describe('findExecutable', () => {
  it('finds node on the PATH', () => {
    const found = findExecutable('node');
    expect(found).toBeTruthy();
    expect(path.isAbsolute(found)).toBe(true);
  });

  it('returns null for a missing binary or empty PATH', () => {
    expect(findExecutable('definitely-not-a-real-binary-xyz')).toBeNull();
    expect(findExecutable('node', '')).toBeNull();
    expect(findExecutable('node', '/nonexistent/dir')).toBeNull();
  });

  it('ignores directories that match the name', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xcode-bin-'));
    fs.mkdirSync(path.join(dir, 'fakebin'));
    expect(findExecutable('fakebin', dir)).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('stripPaths', () => {
  it('removes the work directory prefix', () => {
    expect(stripPaths('/tmp/w/main.c:3: error', '/tmp/w')).toBe('main.c:3: error');
    expect(stripPaths('', '/tmp/w')).toBe('');
    expect(stripPaths('x', undefined)).toBe('x');
  });
});

describe('execute', () => {
  it('captures stdout, stderr and the exit code', async () => {
    const result = await execute('node', ['-e', 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)'], {
      cwd: tmpDir,
    });
    expect(result).toMatchObject({ stdout: 'out', stderr: 'err', exitCode: 3, timedOut: false, truncated: false });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('pipes stdin into the process', async () => {
    const result = await execute('node', ['-e', 'process.stdin.on("data", d => process.stdout.write("got:" + d))'], {
      cwd: tmpDir,
      stdin: 'hello',
    });
    expect(result.stdout).toBe('got:hello');
    expect(result.exitCode).toBe(0);
  });

  it('kills processes that exceed the timeout', async () => {
    const result = await execute('node', ['-e', 'setInterval(() => {}, 1000)'], { cwd: tmpDir, timeoutMs: 300 });
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBeNull();
    expect(result.signal).toBe('SIGKILL');
  });

  it('truncates output beyond maxOutput', async () => {
    const result = await execute('node', ['-e', 'process.stdout.write("x".repeat(5000)); process.stderr.write("y".repeat(50))'], {
      cwd: tmpDir,
      maxOutput: 100,
    });
    expect(result.stdout.length).toBe(100);
    expect(result.truncated).toBe(true);
  });

  it('reports spawn failures without throwing', async () => {
    const result = await execute('definitely-not-a-real-binary-xyz', [], { cwd: tmpDir });
    expect(result.exitCode).toBeNull();
    expect(result.stderr).toMatch(/spawn definitely-not-a-real-binary-xyz (ENOENT|EACCES)/);
  });

  it('does not fail when the program exits before reading stdin', async () => {
    const result = await execute('node', ['-e', 'process.exit(0)'], { cwd: tmpDir, stdin: 'x'.repeat(200000) });
    expect(result.exitCode).toBe(0);
  });
});

describe('createRunner (unit, fake exec)', () => {
  const okExec = async () => ({ stdout: 'ok', stderr: '', exitCode: 0, timedOut: false, truncated: false, durationMs: 1 });

  it('lists languages with availability', () => {
    const runner = createRunner({ tmpDir, locate: (bin) => (bin === 'php' || bin === 'java' ? null : `/usr/bin/${bin}`) });
    const list = runner.listLanguages();
    expect(list.map((l) => l.id)).toEqual(Object.keys(LANGUAGES));
    expect(list.find((l) => l.id === 'php').available).toBe(false);
    expect(list.find((l) => l.id === 'java').available).toBe(false); // needs javac AND java
    expect(list.find((l) => l.id === 'c')).toMatchObject({ compiled: true, available: true, lint: true, filename: 'main.c' });
    expect(list.find((l) => l.id === 'python').compiled).toBe(false);
    expect(runner.isAvailable('php')).toBe(false);
    expect(runner.isAvailable('c')).toBe(true);
  });

  it('validates input', async () => {
    const runner = createRunner({ tmpDir, locate: () => null, maxCodeLength: 10, nodePermission: false });
    await expect(runner.run({ language: 'brainfuck', code: 'x' })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 42, code: 'x' })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 'c', code: '' })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 'c', code: '   ' })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 'c', code: 12 })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 'c', code: 'x'.repeat(11) })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 'c', code: 'x', stdin: 5 })).rejects.toMatchObject({ status: 400 });
    await expect(runner.run({ language: 'c', code: 'x' })).rejects.toMatchObject({ status: 503 });
  });

  it('runs interpreted languages and cleans up the work dir', async () => {
    const exec = vi.fn(okExec);
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
    const result = await runner.run({ language: 'python', code: 'print(1)', stdin: 'in' });
    expect(result).toMatchObject({ language: 'python', phase: 'run', ok: true, stdout: 'ok', exitCode: 0 });
    expect(exec).toHaveBeenCalledTimes(1);
    const [cmd, args, opts] = exec.mock.calls[0];
    expect(cmd).toBe('python3');
    expect(args).toContain('-I');
    expect(args.at(-1)).toMatch(/main\.py$/);
    expect(args.at(-3)).toMatch(/python_guard\.py$/);
    expect(opts.stdin).toBe('in');
    expect(fs.existsSync(opts.cwd)).toBe(false);
  });

  it('compiles before running compiled languages', async () => {
    const exec = vi.fn(okExec);
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, timeoutMs: 1000, nodePermission: false });
    const result = await runner.run({ language: 'cpp', code: 'int main(){}' });
    expect(result.phase).toBe('run');
    expect(exec).toHaveBeenCalledTimes(2);
    expect(exec.mock.calls[0][0]).toBe('g++');
    expect(exec.mock.calls[0][2].timeoutMs).toBe(15000);
    expect(exec.mock.calls[1][0]).toMatch(/program$/);
  });

  it('uses language-specific filenames and environment', async () => {
    const exec = vi.fn(okExec);
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
    await runner.run({ language: 'java', code: 'class Main {}' });
    expect(exec.mock.calls[0][1].at(-1)).toMatch(/Main\.java$/);
    expect(exec.mock.calls[1][1]).toContain('Main');
    await runner.run({ language: 'go', code: 'package main' });
    const goCall = exec.mock.calls[2];
    expect(goCall[0]).toBe('go');
    expect(goCall[2].env.GOCACHE).toContain(tmpDir);
    await runner.run({ language: 'javascript', code: '1' });
    expect(exec.mock.calls[3][1]).not.toContain('--permission');
  });

  it('returns compile errors with paths stripped', async () => {
    const exec = vi.fn(async (cmd, args, { cwd }) => ({
      stdout: '',
      stderr: `${cwd}/main.c:1:1: error: boom`,
      exitCode: 1,
      timedOut: false,
      truncated: false,
      durationMs: 1,
    }));
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
    const result = await runner.run({ language: 'c', code: 'nope' });
    expect(result).toMatchObject({ phase: 'compile', ok: false, exitCode: 1, stderr: 'main.c:1:1: error: boom' });
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('marks timed out runs', async () => {
    const exec = vi.fn(async () => ({ stdout: 'partial', stderr: '', exitCode: null, timedOut: true, truncated: false, durationMs: 1 }));
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, timeoutMs: 123, nodePermission: true });
    const result = await runner.run({ language: 'javascript', code: 'while(1){}' });
    expect(exec.mock.calls[0][1].slice(0, 3)).toEqual(['--permission', expect.stringMatching(/^--allow-fs-read=/), expect.stringMatching(/^--allow-fs-write=/)]);
    expect(result.ok).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(result.stderr).toContain('123 ms');
  });

  it('uses defaults when no options are passed', async () => {
    const runner = createRunner();
    expect(runner.languages).toBe(LANGUAGES);
    expect(typeof runner.isAvailable('javascript')).toBe('boolean');
    expect(typeof (await runner.supportsNodePermission())).toBe('boolean');
    expect(nodePermissionFlags('/w', false)).toEqual([]);
    expect(nodePermissionFlags('/w', true)).toEqual(['--permission', '--allow-fs-read=/w', '--allow-fs-write=/w']);
  });

  it('verifies toolchains by running them and rejects stub binaries', async () => {
    // macOS ships /usr/bin/java + javac stubs that exist but exit 1 when no JDK is installed.
    const exec = vi.fn(async (cmd, args) => ({
      stdout: '',
      stderr: cmd === 'java' ? 'Unable to locate a Java Runtime.' : '',
      exitCode: cmd === 'java' && args.includes('-version') ? 1 : 0,
      timedOut: false,
      truncated: false,
      durationMs: 1,
    }));
    const runner = createRunner({ tmpDir, locate: (bin) => (bin === 'php' ? null : `/usr/bin/${bin}`), exec, probeRuntimes: true, nodePermission: false });
    expect(runner.isAvailable('java')).toBe(true); // PATH lookup only, before probing
    const available = await runner.probeAll();
    expect(available.java).toBe(false);
    expect(available.php).toBe(false);
    expect(available.c).toBe(true);
    expect(runner.isAvailable('java')).toBe(false);
    expect(runner.listLanguages().find((l) => l.id === 'java').available).toBe(false);
    expect(exec).toHaveBeenCalledWith('javac', ['-version'], expect.anything());
    expect(exec).toHaveBeenCalledWith('go', ['version'], expect.anything());
    expect(exec).toHaveBeenCalledWith('lua', ['-v'], expect.anything());
    // cached: a second probe does not re-run the binaries
    const calls = exec.mock.calls.length;
    await runner.probeAll();
    expect(exec.mock.calls.length).toBe(calls);
    await expect(runner.run({ language: 'java', code: 'class Main {}' })).rejects.toMatchObject({ status: 503 });
    expect(await runner.lint({ language: 'java', code: 'class Main {}' })).toMatchObject({ supported: false });
  });

  it('treats probe crashes as unavailable and skips probing with a fake locator', async () => {
    const crashing = createRunner({ tmpDir, locate: () => '/bin/x', exec: vi.fn(async () => { throw new Error('boom'); }), probeRuntimes: true });
    expect((await crashing.probeAll()).c).toBe(false);
    const exec = vi.fn(okExec);
    const trusting = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
    expect((await trusting.probeAll()).c).toBe(true);
    expect(exec).not.toHaveBeenCalled();
  });

  it('probes node permission support once and tolerates probe failures', async () => {
    const exec = vi.fn(async (cmd, args) => ({ stdout: 'permission-ok', stderr: '', exitCode: args.includes('--permission') ? 9 : 0, timedOut: false, truncated: false, durationMs: 1 }));
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec });
    expect(await runner.supportsNodePermission()).toBe(false);
    expect(await runner.supportsNodePermission()).toBe(false);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec.mock.calls[0][1].at(-1)).toMatch(/probe\.js$/);
    const silent = createRunner({ tmpDir, locate: () => '/bin/x', exec: vi.fn(async () => ({ stdout: '', stderr: '', exitCode: 0, timedOut: false, truncated: false, durationMs: 1 })) });
    expect(await silent.supportsNodePermission()).toBe(false); // exit 0 but the script did not actually run
    const failing = createRunner({ tmpDir, locate: () => '/bin/x', exec: vi.fn(async () => { throw new Error('spawn failed'); }) });
    expect(await failing.supportsNodePermission()).toBe(false);
  });

  describe('runProject (unit, fake exec)', () => {
    it('validates the project input', async () => {
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec: vi.fn(okExec), nodePermission: false });
      await expect(runner.runProject({ language: 'c', files: [], entry: 'main.c' })).rejects.toMatchObject({ status: 400 });
      await expect(runner.runProject({ files: [{ path: 'a.txt', content: 'x' }], entry: 'a.txt' })).rejects.toMatchObject({ status: 400 });
      await expect(runner.runProject({ language: 'c', files: [{ path: 'a.c', content: 'x' }], entry: 'b.c' })).rejects.toMatchObject({ status: 400, message: /does not exist/ });
      await expect(runner.runProject({ language: 'c', files: [{ path: 'a.c', content: '  ' }], entry: 'a.c' })).rejects.toMatchObject({ status: 400 });
      await expect(runner.runProject({ language: 'c', files: [{ path: 'a.c', content: 'x' }], entry: 'a.c', stdin: 1 })).rejects.toMatchObject({ status: 400 });
      await expect(runner.runProject({ language: 'c', files: [{ path: 'a.c', content: 'x' }, { path: 'b.c', content: 5 }], entry: 'a.c' })).rejects.toMatchObject({ status: 400 });
      const offline = createRunner({ tmpDir, locate: () => null, exec: vi.fn(okExec), nodePermission: false });
      await expect(offline.runProject({ language: 'c', files: [{ path: 'a.c', content: 'x' }], entry: 'a.c' })).rejects.toMatchObject({ status: 503 });
    });

    it('rejects projects whose imports escape the workspace before running anything', async () => {
      const exec = vi.fn(okExec);
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
      const files = [
        { path: 'main.py', content: 'from .helpers import h' },
        { path: 'helpers.py', content: 'from ..secrets import key' },
        { path: 'native.c', content: '#include "/etc/passwd"' },
      ];
      const error = await runner.runProject({ files, entry: 'main.py' }).catch((e) => e);
      expect(error.status).toBe(422);
      expect(error.message).toMatch(/Imports must stay inside your workspace/);
      expect(error.details.violations.map((v) => v.file)).toEqual(['helpers.py', 'native.c']);
      expect(exec).not.toHaveBeenCalled();
    });

    it('materialises every file, compiles all sources and runs the entry', async () => {
      const exec = vi.fn(async (cmd, args, { cwd }) => {
        if (cmd === 'gcc') {
          for (const src of args.filter((a) => a.endsWith('.c'))) expect(fs.existsSync(src)).toBe(true);
          expect(fs.existsSync(path.join(cwd, 'lib', 'mathx.h'))).toBe(true);
          expect((fs.statSync(cwd).mode & 0o777).toString(8)).toBe('700');
        }
        return okExec();
      });
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
      const result = await runner.runProject({ files: TEMPLATES.c.files, entry: 'main.c' });
      expect(result).toMatchObject({ language: 'c', entry: 'main.c', phase: 'run', ok: true });
      const gccArgs = exec.mock.calls[0][1];
      expect(gccArgs.filter((a) => a.endsWith('.c')).map((a) => path.relative(exec.mock.calls[0][2].cwd, a)).sort()).toEqual(['lib/mathx.c', 'main.c']);
      expect(fs.existsSync(exec.mock.calls[0][2].cwd)).toBe(false);
    });

    it('restricts Go to the entry directory and runs Java by class name', async () => {
      const exec = vi.fn(okExec);
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
      await runner.runProject({ files: [{ path: 'cmd/main.go', content: 'package main' }, { path: 'other/x.go', content: 'package other' }], entry: 'cmd/main.go' });
      expect(exec.mock.calls[0][1].filter((a) => a.endsWith('.go'))).toHaveLength(1);
      await runner.runProject({ files: TEMPLATES.java.files, entry: 'Main.java' });
      expect(exec.mock.calls[2][1].filter((a) => a.endsWith('.java'))).toHaveLength(2);
      expect(exec.mock.calls[3][1].at(-1)).toBe('Main');
    });
  });

  describe('lintProject (unit, fake exec)', () => {
    it('validates input and filters diagnostics to the requested file', async () => {
      const exec = vi.fn(async (cmd, args, { cwd }) => ({ stdout: '', stderr: `${cwd}/lib/mathx.h:2:1: error: other\n${cwd}/main.c:3:4: warning: mine`, exitCode: 1, timedOut: false, truncated: false, durationMs: 1 }));
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
      await expect(runner.lintProject({ files: 'no', path: 'main.c' })).rejects.toMatchObject({ status: 400 });
      await expect(runner.lintProject({ files: [], path: 'main.c' })).rejects.toMatchObject({ status: 400, message: /does not exist/ });
      await expect(runner.lintProject({ files: [{ path: 'x.unknownext', content: '' }], path: 'x.unknownext' })).rejects.toMatchObject({ status: 400 });
      const result = await runner.lintProject({ files: TEMPLATES.c.files, path: 'main.c' });
      expect(result.diagnostics).toEqual([{ line: 3, column: 4, severity: 'warning', message: 'mine', source: 'gcc' }]);
      expect(result.path).toBe('main.c');
      const empty = await runner.lintProject({ files: [{ path: 'a.py', content: '   ' }], path: 'a.py' });
      expect(empty).toMatchObject({ supported: true, diagnostics: [] });
    });
  });

  describe('lint', () => {
    it('validates input', async () => {
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', maxCodeLength: 5 });
      await expect(runner.lint({ language: 'nope', code: '' })).rejects.toMatchObject({ status: 400 });
      await expect(runner.lint({ language: 'c', code: 1 })).rejects.toMatchObject({ status: 400 });
      await expect(runner.lint({ language: 'c', code: 'x'.repeat(6) })).rejects.toMatchObject({ status: 400 });
    });

    it('reports unsupported when the toolchain is missing and skips empty code', async () => {
      const exec = vi.fn(okExec);
      const offline = createRunner({ tmpDir, locate: () => null, exec });
      expect(await offline.lint({ language: 'c', code: 'int main(){}' })).toEqual({ language: 'c', path: 'main.c', supported: false, diagnostics: [], durationMs: 0 });
      const online = createRunner({ tmpDir, locate: () => '/bin/x', exec });
      expect(await online.lint({ language: 'c', code: '   ' })).toMatchObject({ supported: true, diagnostics: [] });
      expect(exec).not.toHaveBeenCalled();
    });

    it('parses diagnostics and strips paths', async () => {
      const exec = vi.fn(async (cmd, args, { cwd }) => ({
        stdout: '',
        stderr: `${cwd}/main.c:2:3: error: boom`,
        exitCode: 1,
        timedOut: false,
        truncated: false,
        durationMs: 1,
      }));
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, nodePermission: false });
      const result = await runner.lint({ language: 'c', code: 'int main( {' });
      expect(result.supported).toBe(true);
      expect(result.diagnostics).toEqual([{ line: 2, column: 3, severity: 'error', message: 'boom', source: 'gcc' }]);
      expect(exec.mock.calls[0][1]).toContain('-fsyntax-only');
      expect(fs.existsSync(exec.mock.calls[0][2].cwd)).toBe(false);
    });

    it('surfaces unparseable tool failures as a single diagnostic', async () => {
      const exec = vi.fn(async () => ({ stdout: '', stderr: 'weird crash\nmore', exitCode: 2, timedOut: false, truncated: false, durationMs: 1 }));
      const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec });
      const result = await runner.lint({ language: 'python', code: 'x' });
      expect(result.diagnostics).toEqual([{ line: 1, column: 1, severity: 'error', message: 'weird crash', source: 'python' }]);
      const empty = vi.fn(async () => ({ stdout: '', stderr: '', exitCode: 2, timedOut: false, truncated: false, durationMs: 1 }));
      const r2 = await createRunner({ tmpDir, locate: () => '/bin/x', exec: empty }).lint({ language: 'python', code: 'x' });
      expect(r2.diagnostics[0].message).toBe('Syntax check failed');
    });
  });
});

describe('createRunner (integration with real toolchains)', () => {
  // Toolchains differ between machines (and macOS ships stub `java`/`javac` binaries that
  // exit 1). Availability is therefore *probed* once, and each test skips itself when the
  // runtimes it needs are not really installed – so the suite passes everywhere and the
  // skipped tests show up as "↓" in the report instead of failing.
  const runner = createRunner({ tmpDir, timeoutMs: 4000 });
  let available = {};

  beforeAll(async () => {
    available = await runner.probeAll();
    const missing = Object.entries(available).filter(([, ok]) => !ok).map(([id]) => id);
    if (missing.length > 0) console.info(`[runner integration] skipping tests for uninstalled runtimes: ${missing.join(', ')}`);
  });

  /** Skip the current test unless every listed runtime is installed and working. */
  const requires = (ctx, ...ids) => {
    const absent = ids.filter((id) => !available[id]);
    if (absent.length > 0) ctx.skip(`requires ${absent.join(', ')} (not installed)`);
  };

  it('executes JavaScript with stdin', async (ctx) => {
    requires(ctx, 'javascript');
    const result = await runner.run({
      language: 'javascript',
      code: 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log("hi "+d.trim()))',
      stdin: 'there\n',
    });
    expect(result.ok).toBe(true);
    expect(result.stdout.trim()).toBe('hi there');
  });

  it('executes Python and reports runtime errors', async (ctx) => {
    requires(ctx, 'python');
    const ok = await runner.run({ language: 'python', code: 'print(sum(range(5)))' });
    expect(ok).toMatchObject({ ok: true, stdout: '10\n', exitCode: 0 });
    const bad = await runner.run({ language: 'python', code: 'raise ValueError("nope")' });
    expect(bad.ok).toBe(false);
    expect(bad.exitCode).toBe(1);
    expect(bad.stderr).toContain('ValueError: nope');
    expect(bad.stderr).not.toContain(tmpDir);
  });

  it('compiles and runs C', async (ctx) => {
    requires(ctx, 'c');
    const result = await runner.run({ language: 'c', code: '#include <stdio.h>\nint main(){printf("c ok");return 7;}' });
    expect(result).toMatchObject({ phase: 'run', stdout: 'c ok', exitCode: 7, ok: false });
    const broken = await runner.run({ language: 'c', code: 'int main( {' });
    expect(broken.phase).toBe('compile');
    expect(broken.stderr).toContain('main.c');
    expect(broken.stderr).not.toContain(tmpDir);
  });

  it('compiles and runs C++', async (ctx) => {
    requires(ctx, 'cpp');
    const result = await runner.run({ language: 'cpp', code: '#include <iostream>\nint main(){std::cout<<"cpp ok";}' });
    expect(result).toMatchObject({ ok: true, stdout: 'cpp ok' });
  });

  it('runs TypeScript through node type stripping', async (ctx) => {
    requires(ctx, 'typescript');
    const result = await runner.run({ language: 'typescript', code: 'const n: number = 6 * 7; console.log(`ts ${n}`);' });
    expect(result).toMatchObject({ ok: true, stdout: 'ts 42\n' });
  });

  it('runs Bash', async (ctx) => {
    requires(ctx, 'bash');
    expect((await runner.run({ language: 'bash', code: 'echo "bash $((6*7))"' })).stdout).toBe('bash 42\n');
  });

  it('runs Perl', async (ctx) => {
    requires(ctx, 'perl');
    expect((await runner.run({ language: 'perl', code: 'print "perl ok\\n";' })).stdout).toBe('perl ok\n');
  });

  it('runs PHP', async (ctx) => {
    requires(ctx, 'php');
    expect((await runner.run({ language: 'php', code: '<?php echo "php ok";' })).stdout).toBe('php ok');
  });

  it('runs Ruby, Lua, Go, Rust and R when installed', async (ctx) => {
    const cases = [
      ['ruby', 'puts "ruby ok"', 'ruby ok\n'],
      ['lua', 'print("lua ok")', 'lua ok\n'],
      ['go', 'package main\nimport "fmt"\nfunc main() { fmt.Println("go ok") }', 'go ok\n'],
      ['rust', 'fn main() { println!("rust ok"); }', 'rust ok\n'],
      ['r', 'cat("r ok\\n")', 'r ok\n'],
    ].filter(([id]) => available[id]);
    if (cases.length === 0) ctx.skip('none of ruby, lua, go, rust, r is installed');
    for (const [language, code, expected] of cases) {
      const result = await runner.run({ language, code });
      expect(result, language).toMatchObject({ ok: true, stdout: expected });
    }
  }, 60000);

  it('runs multi-file Python projects inside the sandbox guard', async (ctx) => {
    requires(ctx, 'python');
    const result = await runner.runProject({ files: TEMPLATES.python.files, entry: 'main.py', stdin: '' });
    expect(result).toMatchObject({ ok: true, stdout: 'fib(10) = 55\nprimes: [2, 3, 5, 7, 11, 13, 17, 19]\n' });

    const outside = await runner.runProject({ files: [{ path: 'main.py', content: 'print(open("/etc/hostname").read())' }], entry: 'main.py' });
    expect(outside.ok).toBe(false);
    expect(outside.stderr).toMatch(/xcode sandbox: access to '\/etc\/hostname' is outside your workspace/);

    const parent = await runner.runProject({ files: [{ path: 'main.py', content: 'import os\nprint(os.listdir(".."))' }], entry: 'main.py' });
    expect(parent.stderr).toMatch(/outside your workspace/);

    const spawn = await runner.runProject({ files: [{ path: 'main.py', content: 'import subprocess\nsubprocess.run(["ls"])' }], entry: 'main.py' });
    expect(spawn.stderr).toMatch(/'subprocess.Popen' is not allowed/);

    const inside = await runner.runProject({
      files: [{ path: 'main.py', content: 'import sys\nopen("note.txt", "w").write("saved")\nprint(open("note.txt").read(), sys.stdin.readline().strip())' }],
      entry: 'main.py',
      stdin: 'echo\n',
    });
    expect(inside).toMatchObject({ ok: true, stdout: 'saved echo\n' });

    const crash = await runner.runProject({ files: [{ path: 'main.py', content: 'import helper\nhelper.boom()' }, { path: 'helper.py', content: 'def boom():\n    return 1 / 0' }], entry: 'main.py' });
    expect(crash.exitCode).toBe(1);
    expect(crash.stderr).not.toMatch(/python_guard|runpy/);
    expect(crash.stderr).toMatch(/File "helper.py", line 2, in boom/);
  });

  it('runs multi-file Node projects with the permission model', async (ctx) => {
    requires(ctx, 'javascript');
    const supported = await runner.supportsNodePermission();
    const result = await runner.runProject({ files: TEMPLATES.javascript.files, entry: 'index.js' });
    expect(result).toMatchObject({ ok: true, stdout: 'Hello, xcode!\nmean of 1..5 = 3\n' });
    const inside = await runner.runProject({ files: [{ path: 'main.js', content: 'const fs = require("fs"); fs.writeFileSync("o.txt", "x"); console.log(fs.readFileSync("o.txt", "utf8"))' }], entry: 'main.js' });
    expect(inside).toMatchObject({ ok: true, stdout: 'x\n' });
    if (supported) {
      const outside = await runner.runProject({ files: [{ path: 'main.js', content: 'console.log(require("fs").readFileSync("/etc/hostname", "utf8"))' }], entry: 'main.js' });
      expect(outside.ok).toBe(false);
      expect(outside.stderr).toMatch(/Access to this API has been restricted/);
    }
  });

  it('runs multi-file TypeScript projects', async (ctx) => {
    requires(ctx, 'typescript');
    expect(await runner.runProject({ files: TEMPLATES.typescript.files, entry: 'src/main.ts' })).toMatchObject({ ok: true, stdout: 'popped 3 size 2\n' });
  });

  it('compiles multi-file C and C++ projects', async (ctx) => {
    requires(ctx, 'c', 'cpp');
    expect(await runner.runProject({ files: TEMPLATES.c.files, entry: 'main.c' })).toMatchObject({ ok: true, stdout: 'square(7) = 49\n' });
    expect(await runner.runProject({ files: TEMPLATES.cpp.files, entry: 'main.cpp' })).toMatchObject({ ok: true, stdout: 'area = 12.5664\n' });
    const lint = await runner.lintProject({ files: TEMPLATES.c.files, path: 'main.c' });
    expect(lint.diagnostics).toEqual([]);
  });

  it('compiles multi-file Java projects', async (ctx) => {
    requires(ctx, 'java');
    expect(await runner.runProject({ files: TEMPLATES.java.files, entry: 'Main.java' })).toMatchObject({ ok: true, stdout: 'Hello, xcode from Java!\n' });
  }, 30000);

  it('lints with the real toolchains', async (ctx) => {
    requires(ctx, 'c', 'python', 'javascript');
    const c = await runner.lint({ language: 'c', code: 'int main() { int x = 1 return 0; }' });
    expect(c.supported).toBe(true);
    expect(c.diagnostics.some((d) => d.severity === 'error' && d.line === 1)).toBe(true);
    expect(JSON.stringify(c.diagnostics)).not.toContain(tmpDir);

    // Exact wording/column of SyntaxErrors varies between Python and Node versions – only check position + severity.
    const py = await runner.lint({ language: 'python', code: 'def f(:\n  pass' });
    expect(py.diagnostics).toHaveLength(1);
    expect(py.diagnostics[0]).toMatchObject({ line: 1, severity: 'error', source: 'python' });
    expect((await runner.lint({ language: 'python', code: 'print(1)' })).diagnostics).toEqual([]);

    const js = await runner.lint({ language: 'javascript', code: 'let x = ;' });
    expect(js.diagnostics).toHaveLength(1);
    expect(js.diagnostics[0]).toMatchObject({ line: 1, severity: 'error', source: 'node' });
    expect((await runner.lint({ language: 'javascript', code: 'console.log(1)' })).diagnostics).toEqual([]);
  });

  it('works when the temp directory is reached through a symlink (macOS /tmp -> /private/tmp)', async (ctx) => {
    requires(ctx, 'python', 'javascript');
    const real = fs.mkdtempSync(path.join(os.tmpdir(), 'xcode-real-'));
    const link = `${real}-link`;
    fs.symlinkSync(real, link);
    try {
      const linked = createRunner({ tmpDir: path.join(link, 'runs'), timeoutMs: 4000 });
      const js = await linked.runProject({ files: TEMPLATES.javascript.files, entry: 'index.js' });
      expect(js).toMatchObject({ ok: true, stdout: 'Hello, xcode!\nmean of 1..5 = 3\n' });
      const py = await linked.runProject({ files: [{ path: 'main.py', content: 'import helper\nhelper.boom()' }, { path: 'helper.py', content: 'def boom():\n    return 1 / 0' }], entry: 'main.py' });
      expect(py.stderr).toMatch(/File "helper.py", line 2, in boom/);
      expect(py.stderr).not.toContain(real);
      expect(py.stderr).not.toContain('/private');
    } finally {
      fs.rmSync(link, { force: true });
      fs.rmSync(real, { recursive: true, force: true });
    }
  });

  it('reports unsupported lint for languages that are not installed', async (ctx) => {
    const missing = Object.keys(available).find((id) => !available[id] && LANGUAGES[id].lint);
    if (!missing) ctx.skip('every language is installed on this machine');
    const result = await runner.lint({ language: missing, code: 'x' });
    expect(result).toMatchObject({ supported: false, diagnostics: [] });
    await expect(runner.run({ language: missing, code: 'x' })).rejects.toMatchObject({ status: 503 });
  });
});
