import { describe, it, expect, beforeEach } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import { createAuthService } from '../src/services/authService.js';
import { buildTree, createWorkspaceService } from '../src/services/workspaceService.js';
import { TEMPLATES, TEMPLATE_IDS } from '../src/data/templates.js';

describe('buildTree', () => {
  it('nests folders and sorts folders first', () => {
    const tree = buildTree([
      { path: 'z.txt', kind: 'file', size: 1 },
      { path: 'src', kind: 'folder' },
      { path: 'src/b.js', kind: 'file', size: 2 },
      { path: 'src/a.js', kind: 'file', size: 3 },
      { path: 'src/lib', kind: 'folder' },
      { path: 'a.txt', kind: 'file', size: 1 },
      { path: 'orphan/child.txt', kind: 'file', size: 1 },
    ]);
    expect(tree.map((n) => n.name)).toEqual(['src', 'a.txt', 'child.txt', 'z.txt']);
    expect(tree[0].children.map((n) => n.name)).toEqual(['lib', 'a.js', 'b.js']);
    expect(tree[0].children[0].children).toEqual([]);
  });
});

describe('workspaceService', () => {
  let db;
  let workspaces;
  let alice;
  let bob;

  beforeEach(() => {
    db = createDatabase(':memory:', { seed: false });
    const auth = createAuthService(db);
    alice = auth.signup({ username: 'alice', email: 'alice@x.io', password: 'password123' }).user.id;
    bob = auth.signup({ username: 'bob', email: 'bob@x.io', password: 'password123' }).user.id;
    workspaces = createWorkspaceService(db, { maxWorkspacesPerUser: 3, maxFilesPerWorkspace: 6, maxFileSize: 64 });
  });

  it('creates workspaces from templates and lists them per user', () => {
    const ws = workspaces.create(alice, { name: '  Demo ', template: 'python' });
    expect(ws).toMatchObject({ name: 'Demo', entry: 'main.py', fileCount: 3 });
    expect(ws.files.map((f) => f.path)).toEqual(['main.py', 'utils', 'utils/__init__.py', 'utils/math_helpers.py']);
    expect(ws.tree.map((n) => n.path)).toEqual(['utils', 'main.py']);
    expect(ws.files.find((f) => f.path === 'main.py').size).toBeGreaterThan(10);
    expect(ws.files[0].content).toBeUndefined();

    workspaces.create(bob, { name: 'Bobs' });
    expect(workspaces.list(alice).map((w) => w.name)).toEqual(['Demo']);
    expect(workspaces.list(bob).map((w) => w.name)).toEqual(['Bobs']);
    for (const id of TEMPLATE_IDS) expect(TEMPLATES[id].label).toBeTruthy();
  });

  it('validates creation input and limits', () => {
    expect(() => workspaces.create(alice, { name: '' })).toThrow(/name is required/);
    expect(() => workspaces.create(alice, { name: 'x'.repeat(61) })).toThrow(/at most 60/);
    expect(() => workspaces.create(alice, { name: 'x', template: 'nope' })).toThrow(/Unknown template/);
    workspaces.create(alice, { name: '1' });
    workspaces.create(alice, { name: '2' });
    workspaces.create(alice, { name: '3' });
    expect(() => workspaces.create(alice, { name: '4' })).toThrow(/at most 3 workspaces/);
  });

  it('never exposes another user\'s workspace', () => {
    const ws = workspaces.create(alice, { name: 'Private', template: 'javascript' });
    for (const op of [
      () => workspaces.get(bob, ws.id),
      () => workspaces.update(bob, ws.id, { name: 'hacked' }),
      () => workspaces.remove(bob, ws.id),
      () => workspaces.readFile(bob, ws.id, 'index.js'),
      () => workspaces.saveFile(bob, ws.id, { path: 'index.js', content: 'x' }),
      () => workspaces.createFolder(bob, ws.id, 'evil'),
      () => workspaces.move(bob, ws.id, { from: 'index.js', to: 'y.js' }),
      () => workspaces.removePath(bob, ws.id, 'index.js'),
      () => workspaces.snapshot(bob, ws.id),
    ]) {
      expect(op).toThrow(/Workspace not found/);
    }
    expect(() => workspaces.get(alice, 'abc')).toThrow(/Workspace not found/);
    expect(() => workspaces.get(alice, 9999)).toThrow(/Workspace not found/);
    expect(workspaces.get(alice, ws.id).name).toBe('Private');
    expect(workspaces.get(alice, String(ws.id)).name).toBe('Private');
  });

  it('updates name and entry, and deletes', () => {
    const ws = workspaces.create(alice, { name: 'W', template: 'c' });
    expect(workspaces.update(alice, ws.id, { name: 'Renamed' }).name).toBe('Renamed');
    expect(workspaces.update(alice, ws.id, { entry: 'lib/mathx.c' }).entry).toBe('lib/mathx.c');
    expect(workspaces.update(alice, ws.id, { entry: '' }).entry).toBe('');
    expect(workspaces.update(alice, ws.id, {}).name).toBe('Renamed');
    expect(() => workspaces.update(alice, ws.id, { entry: 'missing.c' })).toThrow(/existing file/);
    expect(() => workspaces.update(alice, ws.id, { entry: 'lib' })).toThrow(/existing file/);
    expect(workspaces.remove(alice, ws.id)).toEqual({ id: ws.id });
    expect(workspaces.list(alice)).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM files').get().n).toBe(0);
  });

  it('creates, reads and overwrites files (creating parent folders)', () => {
    const ws = workspaces.create(alice, { name: 'W' });
    const saved = workspaces.saveFile(alice, ws.id, { path: '/src/app/main.py/', content: 'print(1)' });
    expect(saved).toMatchObject({ path: 'src/app/main.py', kind: 'file', size: 8, content: 'print(1)' });
    expect(workspaces.get(alice, ws.id).files.map((f) => f.path)).toEqual(['src', 'src/app', 'src/app/main.py']);
    expect(workspaces.saveFile(alice, ws.id, { path: 'src/app/main.py', content: 'print(2)' }).content).toBe('print(2)');
    expect(workspaces.readFile(alice, ws.id, 'src/app/main.py').content).toBe('print(2)');
    expect(workspaces.saveFile(alice, ws.id, { path: 'empty.txt' }).content).toBe('');
    expect(() => workspaces.readFile(alice, ws.id, 'src')).toThrow(/not found/);
    expect(() => workspaces.readFile(alice, ws.id, 'nope.py')).toThrow(/not found/);
    expect(() => workspaces.saveFile(alice, ws.id, { path: 'src', content: '' })).toThrow(/is a folder/);
    expect(() => workspaces.saveFile(alice, ws.id, { path: 'src/app/main.py/x.py', content: '' })).toThrow(/is a file, not a folder/);
    expect(() => workspaces.saveFile(alice, ws.id, { path: '../x', content: '' })).toThrow(/"\." or "\.\."/);
    expect(() => workspaces.saveFile(alice, ws.id, { path: 'x.py', content: 42 })).toThrow(/must be a string/);
    expect(() => workspaces.saveFile(alice, ws.id, { path: 'x.py', content: 'x'.repeat(65) })).toThrow(/at most 0 KB|at most/);
    expect(() => workspaces.saveFile(alice, ws.id, { path: 'x.py', content: 'a\0b' })).toThrow(/Binary/);
  });

  it('enforces the file limit', () => {
    const ws = workspaces.create(alice, { name: 'W' });
    for (let i = 0; i < 6; i += 1) workspaces.saveFile(alice, ws.id, { path: `f${i}.txt`, content: '' });
    expect(() => workspaces.saveFile(alice, ws.id, { path: 'f7.txt', content: '' })).toThrow(/at most 6 files/);
    expect(workspaces.saveFile(alice, ws.id, { path: 'f0.txt', content: 'update ok' }).content).toBe('update ok');
  });

  it('creates folders', () => {
    const ws = workspaces.create(alice, { name: 'W' });
    expect(workspaces.createFolder(alice, ws.id, 'a/b/c')).toMatchObject({ path: 'a/b/c', kind: 'folder', size: 0 });
    expect(workspaces.get(alice, ws.id).files.map((f) => f.path)).toEqual(['a', 'a/b', 'a/b/c']);
    expect(() => workspaces.createFolder(alice, ws.id, 'a/b')).toThrow(/already exists/);
    expect(() => workspaces.createFolder(alice, ws.id, undefined)).toThrow(/string/);
  });

  it('moves files and folders (including descendants and the entry)', () => {
    const ws = workspaces.create(alice, { name: 'W', template: 'typescript' });
    expect(workspaces.move(alice, ws.id, { from: 'src', to: 'app/code' })).toMatchObject({ path: 'app/code', kind: 'folder' });
    const after = workspaces.get(alice, ws.id);
    expect(after.files.map((f) => f.path)).toEqual(['app', 'app/code', 'app/code/main.ts', 'app/code/structures', 'app/code/structures/stack.ts']);
    expect(after.entry).toBe('app/code/main.ts');
    expect(workspaces.move(alice, ws.id, { from: 'app/code/main.ts', to: 'index.ts' })).toMatchObject({ path: 'index.ts', kind: 'file' });
    expect(workspaces.get(alice, ws.id).entry).toBe('index.ts');
    expect(workspaces.move(alice, ws.id, { from: 'index.ts', to: 'index.ts' }).path).toBe('index.ts');
    expect(() => workspaces.move(alice, ws.id, { from: 'nope', to: 'x' })).toThrow(/not found/);
    expect(() => workspaces.move(alice, ws.id, { from: 'ghost', to: 'ghost' })).toThrow(/not found/);
    expect(() => workspaces.move(alice, ws.id, { from: 'index.ts', to: 'app' })).toThrow(/already exists/);
    expect(() => workspaces.move(alice, ws.id, { from: 'app', to: 'app/code/inner' })).toThrow(/inside itself/);
  });

  it('deletes files and folders recursively and clears the entry', () => {
    const ws = workspaces.create(alice, { name: 'W', template: 'c' });
    expect(workspaces.removePath(alice, ws.id, 'lib')).toEqual({ removed: ['lib', 'lib/mathx.c', 'lib/mathx.h'] });
    expect(workspaces.get(alice, ws.id).files.map((f) => f.path)).toEqual(['main.c']);
    expect(workspaces.removePath(alice, ws.id, 'main.c')).toEqual({ removed: ['main.c'] });
    expect(workspaces.get(alice, ws.id).entry).toBe('');
    expect(() => workspaces.removePath(alice, ws.id, 'main.c')).toThrow(/not found/);
  });

  it('snapshots file contents for execution', () => {
    const ws = workspaces.create(alice, { name: 'W', template: 'java' });
    const snap = workspaces.snapshot(alice, ws.id);
    expect(snap.workspace).toMatchObject({ id: ws.id, entry: 'Main.java' });
    expect(snap.files.map((f) => f.path)).toEqual(['Greeter.java', 'Main.java']);
    expect(snap.files[1].content).toContain('class Main');
  });
});
