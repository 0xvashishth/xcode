import { describe, it, expect, beforeEach } from 'vitest';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { __providers, WebsocketProvider } from 'y-websocket';
import { __bindings } from 'y-monaco';
import { collabUrl, colorForUser, createCollabSession, peersFromAwareness, FATAL_CLOSE_CODES, MESSAGE_NOTICE } from './collab.js';

const user = { id: 7, username: 'grace' };

describe('collab helpers', () => {
  it('derives stable colours and websocket urls', () => {
    expect(colorForUser(1)).toBe(colorForUser(1));
    expect(colorForUser(1)).not.toBe(colorForUser(2));
    expect(colorForUser('abc')).toMatch(/^#/);
    expect(colorForUser(undefined)).toMatch(/^#/);
    expect(collabUrl('/api', { origin: 'http://localhost:5173' })).toBe('ws://localhost:5173/api/collab');
    expect(collabUrl('https://xcode.example.com/api/', { origin: 'https://other' })).toBe('wss://xcode.example.com/api/collab');
    expect(collabUrl('http://127.0.0.1:4000/api?x=1')).toBe('ws://127.0.0.1:4000/api/collab');
  });

  it('lists peers from awareness states, deduplicated and sorted', () => {
    const states = new Map([
      [1, { user: { id: 7, name: 'grace' } }], // self
      [2, { user: { id: 8, name: 'zed', color: '#111' } }],
      [3, { user: { id: 8, name: 'zed', color: '#111' } }], // second tab of the same user
      [4, { user: { id: 9, name: 'amy', role: 'viewer' } }],
      [5, {}],
    ]);
    expect(peersFromAwareness(states, 1)).toEqual([
      { clientId: 4, id: 9, name: 'amy', color: undefined, role: 'viewer' },
      { clientId: 2, id: 8, name: 'zed', color: '#111', role: undefined },
    ]);
  });
});

describe('createCollabSession', () => {
  beforeEach(() => {
    __providers.length = 0;
    __bindings.length = 0;
  });

  it('connects with the right room/params and publishes its user in awareness', () => {
    const session = createCollabSession({ workspaceId: 3, path: 'src/main.py', user, role: 'editor', url: 'ws://x/api/collab' });
    const provider = __providers[0];
    expect(provider).toBeInstanceOf(WebsocketProvider);
    expect(provider.url).toBe('ws://x/api/collab');
    expect(provider.room).toBe('3/src%2Fmain.py');
    expect(provider.options).toMatchObject({ params: { workspace: '3', path: 'src/main.py' }, disableBc: true });
    expect(provider.awareness.getLocalState().user).toMatchObject({ id: 7, name: 'grace', role: 'editor' });
    expect(session.status).toBe('connecting');
    expect(session.synced).toBe(false);
    session.destroy();
    expect(provider.destroyed).toBe(true);
  });

  it('tracks status, peers, notices and binds Monaco', () => {
    const session = createCollabSession({ workspaceId: 3, path: 'a.py', user, role: 'owner' });
    const provider = __providers[0];
    const statuses = [];
    const peers = [];
    const notices = [];
    session.on('status', (s) => statuses.push(s));
    session.on('peers', (p) => peers.push(p));
    session.on('notice', (n) => notices.push(n));

    provider.__connect({ text: 'print(1)' });
    expect(session.status).toBe('connected');
    expect(session.text.toString()).toBe('print(1)');
    expect(statuses).toContain('connected');

    provider.__peerJoin(99, { id: 8, name: 'bob', color: '#fff', role: 'editor' });
    expect(peers.at(-1)).toEqual([{ clientId: 99, id: 8, name: 'bob', color: '#fff', role: 'editor' }]);
    expect(session.peers).toHaveLength(1);

    const enc = encoding.createEncoder();
    encoding.writeVarString(enc, JSON.stringify({ type: 'readonly', message: 'nope' }));
    provider.messageHandlers[MESSAGE_NOTICE](null, decoding.createDecoder(encoding.toUint8Array(enc)));
    expect(notices).toEqual([{ type: 'readonly', message: 'nope' }]);
    const bad = encoding.createEncoder();
    encoding.writeVarString(bad, '{not json');
    provider.messageHandlers[MESSAGE_NOTICE](null, decoding.createDecoder(encoding.toUint8Array(bad)));
    expect(notices).toHaveLength(1);

    const editor = {};
    const model = { uri: { path: 'a.py' } };
    session.bind(editor, model);
    expect(__bindings).toHaveLength(1);
    expect(__bindings[0].model).toBe(model);
    expect(model.__collabValue).toBe('print(1)');
    session.bind(editor, model);
    expect(__bindings[0].destroyed).toBe(true);
    expect(__bindings).toHaveLength(2);
    session.bind(null, null);
    expect(__bindings[1].destroyed).toBe(true);
    session.unbind();
    session.destroy();
  });

  it('stops reconnecting on fatal close codes and reports them', () => {
    const session = createCollabSession({ workspaceId: 3, path: 'a.py', user, role: 'viewer' });
    const provider = __providers[0];
    const fatals = [];
    session.on('fatal', (f) => fatals.push(f));
    provider.__connect({ text: '' });
    provider.__close(1006); // transient network drop: not fatal
    expect(fatals).toEqual([]);
    expect(provider.disconnected).toBe(false);
    expect(session.status).toBe('connecting');
    provider.__close(4403);
    expect(fatals).toEqual([{ code: 4403, message: FATAL_CLOSE_CODES[4403] }]);
    expect(provider.disconnected).toBe(true);
    expect(session.status).toBe('error');
    const off = session.on('status', () => {});
    off();
    session.destroy();
  });

  it('uses the real Yjs document so concurrent edits merge', () => {
    const session = createCollabSession({ workspaceId: 1, path: 'a.py', user, role: 'editor' });
    const provider = __providers[0];
    provider.__connect({ text: 'abc' });
    session.text.insert(0, 'X');
    provider.__remoteEdit((t) => t.insert(t.length, 'Z'));
    expect(session.text.toString()).toBe('XabcZ');
    expect(session.doc).toBeInstanceOf(Y.Doc);
    session.destroy();
  });
});
