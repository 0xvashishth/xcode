import { describe, it, expect } from 'vitest';
import { basename, dirname, extension, isInside, normalizeWorkspacePath, resolveRelative } from '../src/services/paths.js';

describe('normalizeWorkspacePath', () => {
  it('accepts and normalises valid paths', () => {
    expect(normalizeWorkspacePath('main.py')).toBe('main.py');
    expect(normalizeWorkspacePath('/src/app/index.js/')).toBe('src/app/index.js');
    expect(normalizeWorkspacePath('  utils/__init__.py ')).toBe('utils/__init__.py');
    expect(normalizeWorkspacePath('.gitignore')).toBe('.gitignore');
    expect(normalizeWorkspacePath('my dir/file (1)+v2.c')).toBe('my dir/file (1)+v2.c');
    expect(normalizeWorkspacePath('', { allowEmpty: true })).toBe('');
  });

  it('rejects traversal, absolute and malformed paths', () => {
    const bad = ['', '..', 'a/../b', './a', 'a/./b', 'a//b', 'a\\b', 'a\0b', '...', 'a/.../b', 'bad|name', 'x?', 'a:b', '<x>', 'tab\there'];
    for (const input of bad) expect(() => normalizeWorkspacePath(input), input).toThrow();
    expect(() => normalizeWorkspacePath(42)).toThrow(/string/);
    expect(() => normalizeWorkspacePath('x'.repeat(600))).toThrow(/at most 512/);
    expect(() => normalizeWorkspacePath(Array(20).fill('d').join('/'))).toThrow(/nested/);
    expect(() => normalizeWorkspacePath('x'.repeat(129))).toThrow(/128/);
  });
});

describe('path helpers', () => {
  it('splits paths', () => {
    expect(dirname('a/b/c.txt')).toBe('a/b');
    expect(dirname('c.txt')).toBe('');
    expect(basename('a/b/c.txt')).toBe('c.txt');
    expect(basename('c.txt')).toBe('c.txt');
    expect(extension('a/b/c.TXT')).toBe('txt');
    expect(extension('Makefile')).toBe('');
    expect(extension('.env')).toBe('');
    expect(isInside('', 'x')).toBe(true);
    expect(isInside('a', 'a/b')).toBe(true);
    expect(isInside('a', 'a')).toBe(true);
    expect(isInside('a', 'ab/c')).toBe(false);
  });

  it('resolves relative imports inside the workspace only', () => {
    expect(resolveRelative('src', './a.js')).toEqual({ ok: true, path: 'src/a.js' });
    expect(resolveRelative('src/lib', '../util')).toEqual({ ok: true, path: 'src/util' });
    expect(resolveRelative('', 'lib/x.h')).toEqual({ ok: true, path: 'lib/x.h' });
    expect(resolveRelative('src', '..')).toEqual({ ok: true, path: '' });
    expect(resolveRelative('', '../x')).toMatchObject({ ok: false, reason: 'escapes the workspace' });
    expect(resolveRelative('a', '../../x')).toMatchObject({ ok: false, reason: 'escapes the workspace' });
    expect(resolveRelative('a', '/etc/passwd')).toMatchObject({ ok: false, reason: 'absolute paths are not allowed' });
    expect(resolveRelative('a', 'C:\\x')).toMatchObject({ ok: false });
    expect(resolveRelative('a', '\\\\server\\share')).toMatchObject({ ok: false });
    expect(resolveRelative('a', '~/x')).toMatchObject({ ok: false, reason: 'home-relative paths are not allowed' });
    expect(resolveRelative('a', 'file:///x')).toMatchObject({ ok: false, reason: 'URLs are not allowed' });
    expect(resolveRelative('a', '')).toMatchObject({ ok: false, reason: 'empty specifier' });
    expect(resolveRelative('a', 'x\0')).toMatchObject({ ok: false });
    expect(resolveRelative('a', 7)).toMatchObject({ ok: false });
  });
});
