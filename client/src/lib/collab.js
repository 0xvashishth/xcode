import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import * as decoding from 'lib0/decoding';
import { API_BASE } from './api.js';

/** Custom server → client notice message (mirrors the server constant). */
export const MESSAGE_NOTICE = 9;
export const TEXT_KEY = 'content';

/** Close codes sent by the server that must NOT trigger a reconnect. */
export const FATAL_CLOSE_CODES = {
  4000: 'The server is restarting – reconnect in a moment.',
  4005: 'This file was moved or renamed.',
  4401: 'Your session has expired. Please sign in again.',
  4403: 'Your access to this workspace was removed.',
  4404: 'This file was deleted.',
};

const PALETTE = ['#7c6cff', '#3ecf8e', '#f5a524', '#f25f5c', '#5a8dee', '#e3c14a', '#d95f5f', '#4fb3d9', '#8a7fd6', '#6fbf73'];

/** Stable colour per user id so a collaborator looks the same in every session. */
export function colorForUser(id) {
  const n = Number(id) || String(id ?? '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return PALETTE[Math.abs(n) % PALETTE.length];
}

/** ws(s)://host/api/collab derived from the API base (absolute or relative). */
export function collabUrl(base = API_BASE, location = globalThis.location) {
  const absolute = /^https?:\/\//i.test(base) ? new URL(base) : new URL(base, location?.origin ?? 'http://localhost');
  absolute.protocol = absolute.protocol === 'https:' ? 'wss:' : 'ws:';
  absolute.pathname = `${absolute.pathname.replace(/\/$/, '')}/collab`;
  absolute.search = '';
  return absolute.toString();
}

/** Turn awareness states into a deduplicated participant list (excluding `selfClientId`). */
export function peersFromAwareness(states, selfClientId) {
  const peers = [];
  const seen = new Set();
  for (const [clientId, state] of states) {
    if (clientId === selfClientId || !state?.user) continue;
    const key = state.user.id ?? clientId;
    if (seen.has(key)) continue;
    seen.add(key);
    peers.push({ clientId, id: state.user.id, name: state.user.name, color: state.user.color, role: state.user.role });
  }
  return peers.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/**
 * A live editing session for one workspace file.
 *
 * Lifecycle: `createCollabSession(...)` connects immediately; call
 * `bind(editor, model)` once Monaco has the file's model, and `destroy()` when
 * the file is closed. Events: `status`, `peers`, `notice`, `fatal`.
 */
export function createCollabSession({ workspaceId, path, user, role, url = collabUrl(), Provider = WebsocketProvider, Binding = MonacoBinding }) {
  const doc = new Y.Doc();
  const text = doc.getText(TEXT_KEY);
  const room = `${workspaceId}/${encodeURIComponent(path)}`;
  const provider = new Provider(url, room, doc, { params: { workspace: String(workspaceId), path }, disableBc: true });
  const listeners = { status: new Set(), peers: new Set(), notice: new Set(), fatal: new Set() };
  const emit = (event, payload) => listeners[event].forEach((cb) => cb(payload));
  let binding = null;
  let synced = false;
  let fatal = null;

  provider.awareness.setLocalStateField('user', { id: user?.id, name: user?.username ?? 'Anonymous', color: colorForUser(user?.id), role });

  // Server notices (read-only rejections, welcome) use a custom message type.
  provider.messageHandlers[MESSAGE_NOTICE] = (encoder, decoder) => {
    try {
      emit('notice', JSON.parse(decoding.readVarString(decoder)));
    } catch {
      /* ignore malformed notices */
    }
  };

  const status = () => (fatal ? 'error' : !provider.wsconnected ? 'connecting' : synced ? 'connected' : 'syncing');

  provider.on('status', () => emit('status', status()));
  provider.on('sync', (isSynced) => {
    synced = Boolean(isSynced);
    emit('status', status());
  });
  provider.on('connection-close', (event) => {
    const code = event?.code;
    if (code && FATAL_CLOSE_CODES[code]) {
      fatal = { code, message: FATAL_CLOSE_CODES[code] };
      provider.disconnect();
      emit('fatal', fatal);
      emit('status', status());
    }
  });
  provider.awareness.on('change', () => emit('peers', peersFromAwareness(provider.awareness.getStates(), doc.clientID)));

  return {
    doc,
    text,
    provider,
    path,
    get status() {
      return status();
    },
    get synced() {
      return synced;
    },
    get peers() {
      return peersFromAwareness(provider.awareness.getStates(), doc.clientID);
    },
    on(event, cb) {
      listeners[event].add(cb);
      return () => listeners[event].delete(cb);
    },
    /** Attach Monaco. Safe to call repeatedly (re-binds to the new model). */
    bind(editor, model) {
      binding?.destroy();
      binding = null;
      if (!editor || !model) return;
      binding = new Binding(text, model, new Set([editor]), provider.awareness);
    },
    unbind() {
      binding?.destroy();
      binding = null;
    },
    destroy() {
      binding?.destroy();
      binding = null;
      provider.awareness.setLocalState(null);
      provider.destroy();
      doc.destroy();
    },
  };
}
