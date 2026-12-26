import { useEffect, useRef, useState } from 'react';
import { createCollabSession } from '../lib/collab.js';

/**
 * Keep one live collaboration session for the file shown in the editor.
 *
 * @param {object} options
 * @param {number|string} options.workspaceId
 * @param {string|null} options.path        active file (null = nothing open)
 * @param {object} options.editor           Monaco editor instance (from onMount) or null
 * @param {object} options.user             signed-in user
 * @param {string} options.role             'owner' | 'editor' | 'viewer'
 * @param {boolean} [options.enabled]
 * @param {Function} [options.createSession] injectable factory (tests)
 * @returns {{ status, peers, notice, fatal, live }}
 */
export function useCollab({ workspaceId, path, editor, user, role, enabled = true, createSession = createCollabSession }) {
  const [state, setState] = useState({ status: 'off', peers: [], notice: null, fatal: null });
  const sessionRef = useRef(null);

  useEffect(() => {
    if (!enabled || !workspaceId || !path || !editor || !user) {
      setState({ status: 'off', peers: [], notice: null, fatal: null });
      return undefined;
    }
    let disposed = false;
    const session = createSession({ workspaceId, path, user, role });
    sessionRef.current = session;
    setState({ status: session.status, peers: [], notice: null, fatal: null });

    const offs = [
      session.on('status', (status) => !disposed && setState((s) => ({ ...s, status }))),
      session.on('peers', (peers) => !disposed && setState((s) => ({ ...s, peers }))),
      session.on('notice', (notice) => !disposed && setState((s) => ({ ...s, notice }))),
      session.on('fatal', (fatal) => !disposed && setState((s) => ({ ...s, fatal }))),
    ];

    // Bind once the document is in sync (so the editor never flashes an empty buffer)
    // and whenever Monaco swaps in the model for this path.
    const modelMatches = (model) => {
      if (!model) return false;
      const uriPath = String(model.uri?.path ?? model.uri ?? '');
      return uriPath === path || uriPath.endsWith(`/${path}`);
    };
    const tryBind = () => {
      if (disposed || !session.synced) return;
      const model = editor.getModel?.();
      if (modelMatches(model)) session.bind(editor, model);
    };
    offs.push(session.on('status', (status) => status === 'connected' && tryBind()));
    const modelListener = editor.onDidChangeModel?.(() => tryBind());
    tryBind();

    return () => {
      disposed = true;
      offs.forEach((off) => off());
      modelListener?.dispose?.();
      session.destroy();
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [workspaceId, path, editor, user, role, enabled, createSession]);

  return { ...state, live: state.status === 'connected', session: sessionRef.current };
}
