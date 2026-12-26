import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import * as Y from 'yjs';
import { createApp } from '../src/app.js';
import { Room, CLOSE_CODES, diffText } from '../src/collab/collabServer.js';
import { connectClient, sleep } from './collabClient.js';

describe('diffText', () => {
  it('computes minimal edits', () => {
    expect(diffText('hello world', 'hello there world')).toEqual({ index: 6, remove: 0, insert: 'there ' });
    expect(diffText('abc', 'abc')).toEqual({ index: 3, remove: 0, insert: '' });
    expect(diffText('abc', '')).toEqual({ index: 0, remove: 3, insert: '' });
    expect(diffText('', 'xyz')).toEqual({ index: 0, remove: 0, insert: 'xyz' });
    expect(diffText('aXc', 'aYc')).toEqual({ index: 1, remove: 1, insert: 'Y' });
  });
});

describe('Room', () => {
  it('initialises from text or stored state and applies REST edits minimally', () => {
    const fresh = new Room({ key: 'k', workspaceId: 1, path: 'a.py', initialText: 'print(1)' });
    expect(fresh.text).toBe('print(1)');
    expect(fresh.setText('print(1)')).toBe(false);
    expect(fresh.setText('print(2)')).toBe(true);
    expect(fresh.text).toBe('print(2)');
    const state = Y.encodeStateAsUpdate(fresh.doc);
    const restored = new Room({ key: 'k', workspaceId: 1, path: 'a.py', initialText: 'ignored', state });
    expect(restored.text).toBe('print(2)');
    fresh.destroy();
    restored.destroy();
  });

  it('persists on a debounce and on flush', async () => {
    const persisted = [];
    const room = new Room({ key: 'k', workspaceId: 1, path: 'a.py', initialText: '', onPersist: (r, data) => persisted.push(data.text), persistDelayMs: 20 });
    expect(room.flush()).toBe(false);
    room.doc.getText('content').insert(0, 'a');
    room.doc.getText('content').insert(1, 'b');
    expect(persisted).toEqual([]);
    await sleep(40);
    expect(persisted).toEqual(['ab']);
    room.doc.getText('content').insert(2, 'c');
    expect(room.flush()).toBe(true);
    expect(persisted).toEqual(['ab', 'abc']);
    expect(room.flush()).toBe(false);
    room.destroy();
  });
});

describe('collaboration server', () => {
  let app;
  let server;
  let collab;
  let url;
  let alice;
  let bob;
  let carol;
  let ws;
  const clients = [];

  const connect = (opts) => {
    const c = connectClient(url, { workspace: ws.id, path: 'main.py', ...opts });
    clients.push(c);
    return c;
  };

  beforeEach(async () => {
    app = createApp({ config: { tmpDir: '/tmp/xcode-collab-tests', clientDist: '/missing' } });
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, r));
    url = `ws://127.0.0.1:${server.address().port}/api/collab`;
    collab = app.locals.attachCollab(server, { persistDelayMs: 30 });
    const { auth, workspaces } = app.locals.services;
    alice = auth.signup({ username: 'alice', email: 'alice@x.io', password: 'password123' });
    bob = auth.signup({ username: 'bob', email: 'bob@x.io', password: 'password123' });
    carol = auth.signup({ username: 'carol', email: 'carol@x.io', password: 'password123' });
    ws = workspaces.create(alice.user.id, { name: 'Shared', template: 'python' });
    workspaces.share(alice.user.id, ws.id, { user: 'bob', role: 'editor' });
    workspaces.share(alice.user.id, ws.id, { user: 'carol', role: 'viewer' });
  });

  afterEach(async () => {
    clients.splice(0).forEach((c) => c.destroy());
    collab.close();
    await new Promise((r) => server.close(r));
    app.locals.db.close();
  });

  it('syncs the file to new participants and merges concurrent edits from editors', async () => {
    const a = connect({ token: alice.token });
    const b = connect({ token: bob.token });
    await Promise.all([a.open, b.open]);
    await sleep(120);
    expect(a.text()).toContain('from utils.math_helpers import');
    expect(b.text()).toBe(a.text());
    expect(a.notices[0]).toMatchObject({ type: 'welcome' });
    expect(JSON.parse(a.notices[0].message)).toMatchObject({ role: 'owner', path: 'main.py' });
    expect(JSON.parse(b.notices[0].message).role).toBe('editor');

    // concurrent edits at different positions converge without conflicts
    a.insert(0, '# alice\n');
    b.insert(b.text().length, '\n# bob');
    await sleep(150);
    expect(a.text()).toBe(b.text());
    expect(a.text().startsWith('# alice\n')).toBe(true);
    expect(a.text().endsWith('\n# bob')).toBe(true);

    // …and are persisted to the file table + CRDT store
    await sleep(80);
    const { workspaces } = app.locals.services;
    expect(workspaces.readFile(bob.user.id, ws.id, 'main.py').content).toBe(a.text());
    expect(app.locals.db.prepare('SELECT COUNT(*) AS n FROM collab_docs WHERE workspace_id = ?').get(ws.id).n).toBe(1);
    expect(collab.stats().rooms).toEqual([{ key: `${ws.id}:main.py`, participants: 2, rejectedUpdates: 0 }]);
  });

  it('lets viewers read and see presence but drops their document updates', async () => {
    const a = connect({ token: alice.token });
    const c = connect({ token: carol.token });
    await Promise.all([a.open, c.open]);
    await sleep(120);
    expect(c.text()).toBe(a.text());

    c.insert(0, 'HACKED\n');
    await sleep(120);
    expect(a.text().startsWith('HACKED')).toBe(false);
    expect(c.notices.some((n) => n.type === 'readonly')).toBe(true);
    expect(collab.stats().rooms[0].rejectedUpdates).toBeGreaterThan(0);
    const { workspaces } = app.locals.services;
    expect(workspaces.readFile(alice.user.id, ws.id, 'main.py').content.startsWith('HACKED')).toBe(false);

    // presence flows both ways
    a.awareness.setLocalState({ user: { name: 'alice' } });
    c.awareness.setLocalState({ user: { name: 'carol' } });
    await sleep(120);
    expect([...a.awareness.getStates().values()].map((s) => s.user?.name).sort()).toEqual(['alice', 'carol']);
    expect([...c.awareness.getStates().values()].map((s) => s.user?.name).sort()).toEqual(['alice', 'carol']);

    // leaving removes the presence state for the others
    c.destroy();
    await sleep(120);
    expect([...a.awareness.getStates().values()].map((s) => s.user?.name)).toEqual(['alice']);
  });

  it('answers awareness queries and ignores unknown messages', async () => {
    const a = connect({ token: alice.token });
    const b = connect({ token: bob.token });
    await Promise.all([a.open, b.open]);
    a.awareness.setLocalState({ user: { name: 'alice' } });
    await sleep(100);
    b.queryAwareness();
    b.sendRaw(new Uint8Array([7, 1, 2, 3]));
    b.sendRaw(new Uint8Array([2]));
    await sleep(100);
    expect([...b.awareness.getStates().values()].some((s) => s.user?.name === 'alice')).toBe(true);
    expect(collab.stats().rooms[0].participants).toBe(2);
  });

  it('rejects anonymous, unknown-workspace, unknown-file and bad-path connections at the HTTP layer', async () => {
    const cases = [
      [{ token: 'nope' }, 401],
      [{ token: alice.token, workspace: 9999 }, 404],
      [{ token: alice.token, path: 'missing.py' }, 404],
      [{ token: alice.token, path: '../etc/passwd' }, 400],
    ];
    for (const [opts, status] of cases) {
      const c = connect(opts);
      const error = await c.failed;
      expect(error.message, JSON.stringify(opts)).toContain(`Unexpected server response: ${status}`);
    }
    const { auth, workspaces } = app.locals.services;
    const dave = auth.signup({ username: 'dave', email: 'dave@x.io', password: 'password123' });
    const stranger = connect({ token: dave.token });
    expect((await stranger.failed).message).toContain('404');
    expect(workspaces.list(dave.user.id)).toEqual([]);
  });

  it('authenticates with the session cookie and ignores other upgrade paths', async () => {
    const WebSocket = (await import('ws')).default;
    const cookieSock = new WebSocket(`${url}?workspace=${ws.id}&path=main.py`, { headers: { cookie: `xcode_session=${alice.token}` } });
    await new Promise((resolve, reject) => {
      cookieSock.on('open', resolve);
      cookieSock.on('error', reject);
    });
    cookieSock.close();
    const other = new WebSocket(`ws://127.0.0.1:${server.address().port}/somewhere-else`);
    const error = await new Promise((resolve) => other.on('error', resolve));
    expect(error.message).toMatch(/Unexpected server response: 404/);
  });

  it('keeps the room in sync with REST edits, renames and deletions', async () => {
    const a = connect({ token: alice.token });
    await a.open;
    await sleep(100);
    const { workspaces } = app.locals.services;

    workspaces.saveFile(bob.user.id, ws.id, { path: 'main.py', content: 'print("rest")' });
    await sleep(100);
    expect(a.text()).toBe('print("rest")');

    // a REST save of a different file does not touch the room
    workspaces.saveFile(alice.user.id, ws.id, { path: 'other.py', content: 'x' });
    expect(a.text()).toBe('print("rest")');

    workspaces.move(alice.user.id, ws.id, { from: 'main.py', to: 'app/main.py' });
    const moved = await a.closed;
    expect(moved.code).toBe(CLOSE_CODES.moved);
    expect(app.locals.db.prepare('SELECT path FROM collab_docs WHERE workspace_id = ?').all(ws.id).map((r) => r.path)).toEqual(['app/main.py']);
    expect(collab.rooms.size).toBe(0);

    const b = connectClient(url, { token: bob.token, workspace: ws.id, path: 'app/main.py' });
    clients.push(b);
    await b.open;
    await sleep(100);
    expect(b.text()).toBe('print("rest")'); // state survived the rename
    b.insert(0, '# keep me\n');
    await sleep(60);
    workspaces.removePath(alice.user.id, ws.id, 'app');
    const removed = await b.closed;
    expect(removed.code).toBe(CLOSE_CODES.notFound);
    expect(app.locals.db.prepare('SELECT COUNT(*) AS n FROM collab_docs WHERE workspace_id = ?').get(ws.id).n).toBe(0);
    expect(() => workspaces.readFile(alice.user.id, ws.id, 'app/main.py')).toThrow(/not found/);
  });

  it('reloads the persisted CRDT state and reconciles a newer REST copy', async () => {
    const a = connect({ token: alice.token });
    await a.open;
    await sleep(80);
    a.insert(0, '# v1\n');
    await sleep(80);
    a.destroy();
    await sleep(80);
    expect(collab.rooms.size).toBe(0);

    // edited through REST while nobody was connected
    const { workspaces } = app.locals.services;
    const current = workspaces.readFile(alice.user.id, ws.id, 'main.py').content;
    expect(current.startsWith('# v1\n')).toBe(true);
    workspaces.saveFile(alice.user.id, ws.id, { path: 'main.py', content: `${current}# v2\n` });

    const b = connect({ token: bob.token });
    await b.open;
    await sleep(120);
    expect(b.text()).toBe(`${current}# v2\n`);
  });

  it('disconnects users whose access is revoked and everyone on shutdown', async () => {
    const c = connect({ token: carol.token });
    const a = connect({ token: alice.token });
    await Promise.all([c.open, a.open]);
    const { workspaces } = app.locals.services;
    workspaces.unshare(alice.user.id, ws.id, carol.user.id);
    expect((await c.closed).code).toBe(CLOSE_CODES.forbidden);
    expect(collab.stats().rooms[0].participants).toBe(1);

    const b = connect({ token: bob.token });
    await b.open;
    workspaces.leave(bob.user.id, ws.id);
    expect((await b.closed).code).toBe(CLOSE_CODES.forbidden);

    collab.close();
    expect((await a.closed).code).toBe(CLOSE_CODES.shutdown);
    expect(collab.rooms.size).toBe(0);
    collab = { close() {} }; // already closed
  });

  it('survives persistence failures and malformed messages', async () => {
    const a = connect({ token: alice.token });
    await a.open;
    await sleep(60);
    const room = collab.rooms.get(`${ws.id}:main.py`);
    const original = app.locals.services.workspaces.writeCollabContent;
    app.locals.services.workspaces.writeCollabContent = () => {
      throw new Error('disk full');
    };
    a.insert(0, 'x');
    await sleep(80);
    app.locals.services.workspaces.writeCollabContent = original;
    a.sendRaw(new Uint8Array([0, 2, 255, 255, 255]));
    await sleep(60);
    expect(room.size).toBe(1);
    expect(collab.authorize({ url: '/not-collab', headers: {} })).toBeNull();
    // y-websocket appends the room name as a path segment
    expect(collab.authorize({ url: `/api/collab/${ws.id}%2Fmain.py?workspace=${ws.id}&path=main.py&token=${alice.token}`, headers: {} })).toMatchObject({ role: 'owner', path: 'main.py' });
  });
});
