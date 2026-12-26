import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCollab } from './useCollab.js';
import { createFakeEditor } from '../test/stubs/monaco.js';

function fakeSessionFactory() {
  const sessions = [];
  const createSession = vi.fn(({ path }) => {
    const listeners = {};
    const session = {
      path,
      status: 'connecting',
      synced: false,
      bind: vi.fn(),
      unbind: vi.fn(),
      destroy: vi.fn(),
      on: (event, cb) => {
        (listeners[event] ??= []).push(cb);
        return () => listeners[event].splice(listeners[event].indexOf(cb), 1);
      },
      __emit: (event, payload) => (listeners[event] ?? []).forEach((cb) => cb(payload)),
      __connect() {
        session.synced = true;
        session.status = 'connected';
        session.__emit('status', 'connected');
      },
    };
    sessions.push(session);
    return session;
  });
  return { createSession, sessions };
}

const user = { id: 1, username: 'grace' };

describe('useCollab', () => {
  it('is off without a file, editor or user', () => {
    const { createSession } = fakeSessionFactory();
    const { result, rerender } = renderHook((props) => useCollab(props), { initialProps: { workspaceId: 1, path: null, editor: null, user, role: 'owner', createSession } });
    expect(result.current).toMatchObject({ status: 'off', peers: [], live: false });
    rerender({ workspaceId: 1, path: 'a.py', editor: null, user, role: 'owner', createSession });
    rerender({ workspaceId: 1, path: 'a.py', editor: createFakeEditor(), user: null, role: 'owner', createSession });
    rerender({ workspaceId: 1, path: 'a.py', editor: createFakeEditor(), user, role: 'owner', createSession, enabled: false });
    expect(createSession).not.toHaveBeenCalled();
  });

  it('creates a session per file, binds once synced and the model matches, and cleans up', () => {
    const { createSession, sessions } = fakeSessionFactory();
    const editor = createFakeEditor({ uri: 'ws/1/other.py' });
    const props = { workspaceId: 1, path: 'main.py', editor, user, role: 'editor', createSession };
    const { result, rerender, unmount } = renderHook((p) => useCollab(p), { initialProps: props });
    expect(createSession).toHaveBeenCalledWith({ workspaceId: 1, path: 'main.py', user, role: 'editor' });
    expect(result.current.status).toBe('connecting');

    act(() => sessions[0].__connect());
    expect(result.current.live).toBe(true);
    expect(sessions[0].bind).not.toHaveBeenCalled(); // model is for a different file

    act(() => editor.__setModelUri('ws/1/main.py'));
    expect(sessions[0].bind).toHaveBeenCalledWith(editor, editor.getModel());

    act(() => sessions[0].__emit('peers', [{ clientId: 2, name: 'bob' }]));
    act(() => sessions[0].__emit('notice', { type: 'readonly', message: 'no' }));
    act(() => sessions[0].__emit('fatal', { code: 4404, message: 'gone' }));
    expect(result.current).toMatchObject({ peers: [{ clientId: 2, name: 'bob' }], notice: { type: 'readonly' }, fatal: { code: 4404 } });

    rerender({ ...props, path: 'utils.py' });
    expect(sessions[0].destroy).toHaveBeenCalled();
    expect(sessions[1].path).toBe('utils.py');
    expect(result.current.status).toBe('connecting');
    act(() => {
      editor.__setModelUri('ws/1/utils.py');
      sessions[1].__connect();
    });
    expect(sessions[1].bind).toHaveBeenCalledTimes(1);

    unmount();
    expect(sessions[1].destroy).toHaveBeenCalled();
    // events after disposal are ignored
    act(() => sessions[1].__emit('status', 'connected'));
  });

  it('binds immediately when the session is already synced on mount', () => {
    const { createSession, sessions } = fakeSessionFactory();
    createSession.mockImplementationOnce((opts) => {
      const s = fakeSessionFactory().createSession(opts);
      s.synced = true;
      s.status = 'connected';
      sessions.push(s);
      return s;
    });
    const editor = createFakeEditor({ uri: 'main.py' });
    renderHook(() => useCollab({ workspaceId: 1, path: 'main.py', editor, user, role: 'owner', createSession }));
    expect(sessions[0].bind).toHaveBeenCalled();
  });
});
