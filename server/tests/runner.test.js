import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LANGUAGES, createRunner, execute, findExecutable, stripPaths } from '../src/services/runner.js';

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
    const runner = createRunner({ tmpDir, locate: (bin) => (bin === 'php' ? null : `/usr/bin/${bin}`) });
    const list = runner.listLanguages();
    expect(list.map((l) => l.id)).toEqual(Object.keys(LANGUAGES));
    expect(list.find((l) => l.id === 'php').available).toBe(false);
    expect(list.find((l) => l.id === 'c')).toMatchObject({ compiled: true, available: true });
    expect(list.find((l) => l.id === 'python').compiled).toBe(false);
    expect(runner.isAvailable('php')).toBe(false);
    expect(runner.isAvailable('c')).toBe(true);
  });

  it('validates input', async () => {
    const runner = createRunner({ tmpDir, locate: () => null, maxCodeLength: 10 });
    await expect(runner.run({ language: 'rust', code: 'x' })).rejects.toMatchObject({ status: 400 });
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
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec });
    const result = await runner.run({ language: 'python', code: 'print(1)', stdin: 'in' });
    expect(result).toMatchObject({ language: 'python', phase: 'run', ok: true, stdout: 'ok', exitCode: 0 });
    expect(exec).toHaveBeenCalledTimes(1);
    const [cmd, args, opts] = exec.mock.calls[0];
    expect(cmd).toBe('python3');
    expect(args.at(-1)).toMatch(/main\.py$/);
    expect(opts.stdin).toBe('in');
    expect(fs.existsSync(opts.cwd)).toBe(false);
  });

  it('compiles before running compiled languages', async () => {
    const exec = vi.fn(okExec);
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, timeoutMs: 1000 });
    const result = await runner.run({ language: 'cpp', code: 'int main(){}' });
    expect(result.phase).toBe('run');
    expect(exec).toHaveBeenCalledTimes(2);
    expect(exec.mock.calls[0][0]).toBe('g++');
    expect(exec.mock.calls[0][2].timeoutMs).toBe(15000);
    expect(exec.mock.calls[1][0]).toMatch(/program$/);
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
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec });
    const result = await runner.run({ language: 'c', code: 'nope' });
    expect(result).toMatchObject({ phase: 'compile', ok: false, exitCode: 1, stderr: 'main.c:1:1: error: boom' });
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('marks timed out runs', async () => {
    const exec = vi.fn(async () => ({ stdout: 'partial', stderr: '', exitCode: null, timedOut: true, truncated: false, durationMs: 1 }));
    const runner = createRunner({ tmpDir, locate: () => '/bin/x', exec, timeoutMs: 123 });
    const result = await runner.run({ language: 'javascript', code: 'while(1){}' });
    expect(result.ok).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(result.stderr).toContain('123 ms');
  });

  it('uses defaults when no options are passed', () => {
    const runner = createRunner();
    expect(runner.languages).toBe(LANGUAGES);
    expect(typeof runner.isAvailable('javascript')).toBe('boolean');
  });
});

describe('createRunner (integration with real toolchains)', () => {
  const runner = createRunner({ tmpDir, timeoutMs: 4000 });
  const hasJs = runner.isAvailable('javascript');
  const hasPy = runner.isAvailable('python');
  const hasC = runner.isAvailable('c');
  const hasCpp = runner.isAvailable('cpp');

  it.runIf(hasJs)('executes JavaScript with stdin', async () => {
    const result = await runner.run({
      language: 'javascript',
      code: 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log("hi "+d.trim()))',
      stdin: 'there\n',
    });
    expect(result.ok).toBe(true);
    expect(result.stdout.trim()).toBe('hi there');
  });

  it.runIf(hasPy)('executes Python and reports runtime errors', async () => {
    const ok = await runner.run({ language: 'python', code: 'print(sum(range(5)))' });
    expect(ok).toMatchObject({ ok: true, stdout: '10\n', exitCode: 0 });
    const bad = await runner.run({ language: 'python', code: 'raise ValueError("nope")' });
    expect(bad.ok).toBe(false);
    expect(bad.exitCode).toBe(1);
    expect(bad.stderr).toContain('ValueError: nope');
    expect(bad.stderr).not.toContain(tmpDir);
  });

  it.runIf(hasC)('compiles and runs C', async () => {
    const result = await runner.run({ language: 'c', code: '#include <stdio.h>\nint main(){printf("c ok");return 7;}' });
    expect(result).toMatchObject({ phase: 'run', stdout: 'c ok', exitCode: 7, ok: false });
    const broken = await runner.run({ language: 'c', code: 'int main( {' });
    expect(broken.phase).toBe('compile');
    expect(broken.stderr).toContain('main.c');
    expect(broken.stderr).not.toContain(tmpDir);
  });

  it.runIf(hasCpp)('compiles and runs C++', async () => {
    const result = await runner.run({ language: 'cpp', code: '#include <iostream>\nint main(){std::cout<<"cpp ok";}' });
    expect(result).toMatchObject({ ok: true, stdout: 'cpp ok' });
  });
});
