import { WebSocketServer } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { tokenFromRequest } from '../middleware/auth.js';
import { normalizeWorkspacePath, isInside } from '../services/paths.js';
import { roleAtLeast } from '../services/workspaceService.js';

/**
 * Real-time collaborative editing (Google-Docs style) for workspace files.
 *
 * Every open file is a Yjs document (a CRDT, so concurrent edits merge without
 * conflicts). Clients speak the y-websocket wire protocol (sync + awareness);
 * the server relays updates, keeps the merged document in SQLite and mirrors
 * the resulting text into `files.content` so runs, lints and the REST API
 * always see what collaborators see.
 *
 * Permissions are enforced here, not in the client: viewers receive the
 * document and everyone's cursors but any document update they send is dropped.
 */

export const MESSAGE_SYNC = 0;
export const MESSAGE_AWARENESS = 1;
export const MESSAGE_AUTH = 2;
export const MESSAGE_QUERY_AWARENESS = 3;
/** Custom message: server -> client notice `{ type, message }` encoded as JSON. */
export const MESSAGE_NOTICE = 9;

export const CLOSE_CODES = {
  shutdown: 4000,
  moved: 4005,
  unauthorized: 4401,
  forbidden: 4403,
  notFound: 4404,
};

export const TEXT_KEY = 'content';
export const COLLAB_PATH = '/api/collab';

/** Smallest edit turning `oldText` into `newText` (common prefix/suffix diff). */
export function diffText(oldText, newText) {
  let start = 0;
  const max = Math.min(oldText.length, newText.length);
  while (start < max && oldText[start] === newText[start]) start += 1;
  let endOld = oldText.length;
  let endNew = newText.length;
  while (endOld > start && endNew > start && oldText[endOld - 1] === newText[endNew - 1]) {
    endOld -= 1;
    endNew -= 1;
  }
  return { index: start, remove: endOld - start, insert: newText.slice(start, endNew) };
}

function encodeNotice(type, message) {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_NOTICE);
  encoding.writeVarString(encoder, JSON.stringify({ type, message }));
  return encoding.toUint8Array(encoder);
}

const send = (ws, data) => {
  if (ws.readyState === ws.OPEN) ws.send(data, (err) => err && ws.terminate());
};

export class Room {
  constructor({ key, workspaceId, path, initialText = '', state = null, onPersist, persistDelayMs = 800 }) {
    this.key = key;
    this.workspaceId = workspaceId;
    this.path = path;
    this.conns = new Map(); // ws -> { user, role, clientIds:Set }
    this.doc = new Y.Doc();
    this.onPersist = onPersist;
    this.persistDelayMs = persistDelayMs;
    this.persistTimer = null;
    this.dirty = false;
    this.rejectedUpdates = 0;

    if (state) Y.applyUpdate(this.doc, state);
    else if (initialText) this.doc.getText(TEXT_KEY).insert(0, initialText);

    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.awareness.setLocalState(null);

    this.doc.on('update', (update, origin) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.broadcast(encoding.toUint8Array(encoder), origin);
      this.dirty = true;
      this.schedulePersist();
    });

    this.awareness.on('update', ({ added, updated, removed }, origin) => {
      const changed = added.concat(updated, removed);
      if (origin && this.conns.has(origin)) {
        const conn = this.conns.get(origin);
        added.forEach((id) => conn.clientIds.add(id));
        removed.forEach((id) => conn.clientIds.delete(id));
      }
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed));
      this.broadcast(encoding.toUint8Array(encoder));
    });
  }

  get text() {
    return this.doc.getText(TEXT_KEY).toString();
  }

  get size() {
    return this.conns.size;
  }

  broadcast(data, except) {
    for (const ws of this.conns.keys()) if (ws !== except) send(ws, data);
  }

  /** Replace the document text with `newText` using a minimal edit (used for REST saves). */
  setText(newText, origin = 'rest') {
    const ytext = this.doc.getText(TEXT_KEY);
    const { index, remove, insert } = diffText(ytext.toString(), newText);
    if (remove === 0 && insert === '') return false;
    this.doc.transact(() => {
      if (remove > 0) ytext.delete(index, remove);
      if (insert) ytext.insert(index, insert);
    }, origin);
    return true;
  }

  schedulePersist() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flush();
    }, this.persistDelayMs);
    this.persistTimer.unref?.();
  }

  /** Persist now (no-op when nothing changed). */
  flush() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (!this.dirty) return false;
    this.dirty = false;
    this.onPersist?.(this, { state: Y.encodeStateAsUpdate(this.doc), text: this.text });
    return true;
  }

  connect(ws, { user, role }) {
    const conn = { user, role, clientIds: new Set() };
    this.conns.set(ws, conn);

    // Step 1 of the sync handshake + the current presence states.
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    send(ws, encoding.toUint8Array(encoder));
    const states = this.awareness.getStates();
    if (states.size > 0) {
      const aw = encoding.createEncoder();
      encoding.writeVarUint(aw, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(aw, awarenessProtocol.encodeAwarenessUpdate(this.awareness, [...states.keys()]));
      send(ws, encoding.toUint8Array(aw));
    }
    send(ws, encodeNotice('welcome', JSON.stringify({ role, path: this.path, participants: this.size })));
    return conn;
  }

  handleMessage(ws, data) {
    const conn = this.conns.get(ws);
    if (!conn) return;
    const decoder = decoding.createDecoder(new Uint8Array(data));
    const messageType = decoding.readVarUint(decoder);
    switch (messageType) {
      case MESSAGE_SYNC: {
        const syncType = decoding.peekVarUint(decoder);
        const canWrite = roleAtLeast(conn.role, 'editor');
        if (!canWrite && syncType !== syncProtocol.messageYjsSyncStep1) {
          // Viewers may request state (step 1) but never push changes (step 2 / update).
          this.rejectedUpdates += 1;
          send(ws, encodeNotice('readonly', 'You have view-only access to this file; your change was not applied.'));
          return;
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, this.doc, ws);
        if (encoding.length(encoder) > 1) send(ws, encoding.toUint8Array(encoder));
        break;
      }
      case MESSAGE_AWARENESS:
        awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(decoder), ws);
        break;
      case MESSAGE_QUERY_AWARENESS: {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(this.awareness, [...this.awareness.getStates().keys()]));
        send(ws, encoding.toUint8Array(encoder));
        break;
      }
      default:
        break; // unknown / auth messages are ignored
    }
  }

  disconnect(ws) {
    const conn = this.conns.get(ws);
    if (!conn) return;
    this.conns.delete(ws);
    awarenessProtocol.removeAwarenessStates(this.awareness, [...conn.clientIds], null);
  }

  /** Close every connection with a code, flushing first. */
  closeAll(code, reason) {
    this.flush();
    for (const ws of this.conns.keys()) {
      try {
        ws.close(code, reason);
      } catch {
        ws.terminate();
      }
    }
    this.conns.clear();
  }

  destroy() {
    this.flush();
    this.awareness.destroy();
    this.doc.destroy();
  }
}

/**
 * @param {object} options
 * @param {import('node:http').Server} options.server   HTTP server to attach the WebSocket endpoint to
 * @param {object} options.auth            auth service (`authenticate(token)`)
 * @param {object} options.workspaces      workspace service
 * @param {object} options.db              SQLite connection (for collab_docs)
 * @param {number} [options.persistDelayMs]
 * @param {Function} [options.log]
 */
export function createCollabServer({ server, auth, workspaces, db, persistDelayMs = 800, log = () => {} }) {
  const rooms = new Map();
  const loadState = db.prepare('SELECT state FROM collab_docs WHERE workspace_id = ? AND path = ?');
  const saveState = db.prepare(`INSERT INTO collab_docs (workspace_id, path, state, updated_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ON CONFLICT(workspace_id, path) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`);
  const deleteState = db.prepare('DELETE FROM collab_docs WHERE workspace_id = ? AND path = ?');
  const listStates = db.prepare('SELECT path FROM collab_docs WHERE workspace_id = ?');
  const moveState = db.prepare('UPDATE collab_docs SET path = ? WHERE workspace_id = ? AND path = ?');

  const roomKey = (workspaceId, path) => `${workspaceId}:${path}`;

  function persist(room, { state, text }) {
    try {
      saveState.run(room.workspaceId, room.path, Buffer.from(state));
      workspaces.writeCollabContent(room.workspaceId, room.path, text);
    } catch (error) {
      log(`collab: failed to persist ${room.key}: ${error.message}`);
    }
  }

  function getRoom(workspaceId, path, initialText) {
    const key = roomKey(workspaceId, path);
    let room = rooms.get(key);
    if (!room) {
      const stored = loadState.get(workspaceId, path);
      room = new Room({
        key,
        workspaceId,
        path,
        initialText,
        state: stored ? new Uint8Array(stored.state) : null,
        onPersist: persist,
        persistDelayMs,
      });
      // The REST copy may be newer than the stored CRDT state (e.g. edited while nobody was connected).
      if (stored && room.text !== initialText) room.setText(initialText, 'rest');
      rooms.set(key, room);
    }
    return room;
  }

  function dropRoomIfEmpty(room) {
    if (room.size > 0) return;
    room.destroy();
    rooms.delete(room.key);
  }

  /** Authenticate + authorise an upgrade request. Returns a context or `{ status, message }`. */
  function authorize(req) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== COLLAB_PATH && !url.pathname.startsWith(`${COLLAB_PATH}/`)) return null;
    const token = url.searchParams.get('token') || tokenFromRequest(req);
    const user = auth.authenticate(token);
    if (!user) return { status: 401, message: 'Authentication required' };
    const workspaceId = url.searchParams.get('workspace');
    let path;
    try {
      path = normalizeWorkspacePath(url.searchParams.get('path') ?? '');
    } catch (error) {
      return { status: 400, message: error.message };
    }
    try {
      const ws = workspaces.requireWorkspace(user.id, workspaceId);
      const file = workspaces.readFile(user.id, workspaceId, path);
      return { user, role: ws.role, workspaceId: ws.id, path, content: file.content };
    } catch (error) {
      return { status: error.status ?? 500, message: error.message };
    }
  }

  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (req, socket, head) => {
    const ctx = authorize(req);
    if (ctx === null) {
      // Not our endpoint. If nobody else handles upgrades (e.g. no dev proxy), answer 404 instead of hanging.
      if (server.listenerCount('upgrade') === 1) {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        socket.destroy();
      }
      return;
    }
    if (ctx.status) {
      socket.write(`HTTP/1.1 ${ctx.status} ${ctx.message}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, ctx));
  };
  server.on('upgrade', onUpgrade);

  wss.on('connection', (ws, req, ctx) => {
    const room = getRoom(ctx.workspaceId, ctx.path, ctx.content);
    room.connect(ws, { user: ctx.user, role: ctx.role });
    log(`collab: ${ctx.user.username} (${ctx.role}) joined ${room.key} [${room.size}]`);
    ws.on('message', (data) => {
      try {
        room.handleMessage(ws, data);
      } catch (error) {
        log(`collab: bad message from ${ctx.user.username}: ${error.message}`);
      }
    });
    const leave = () => {
      room.disconnect(ws);
      if (room.size === 0) {
        room.flush();
        dropRoomIfEmpty(room);
      }
    };
    ws.on('close', leave);
    ws.on('error', leave);
  });

  /** Called by the workspace service when files change through the REST API. */
  const hooks = {
    fileSaved(workspaceId, path, content) {
      rooms.get(roomKey(workspaceId, path))?.setText(content, 'rest');
    },
    pathMoved(workspaceId, from, to) {
      for (const room of [...rooms.values()]) {
        if (room.workspaceId !== workspaceId || !isInside(from, room.path)) continue;
        room.closeAll(CLOSE_CODES.moved, 'File was moved or renamed');
        room.destroy();
        rooms.delete(room.key);
      }
      for (const row of listStates.all(workspaceId)) {
        if (isInside(from, row.path)) moveState.run(row.path === from ? to : `${to}${row.path.slice(from.length)}`, workspaceId, row.path);
      }
    },
    pathRemoved(workspaceId, path) {
      for (const room of [...rooms.values()]) {
        if (room.workspaceId !== workspaceId || !isInside(path, room.path)) continue;
        room.dirty = false; // do not resurrect the deleted file
        room.closeAll(CLOSE_CODES.notFound, 'File was deleted');
        room.destroy();
        rooms.delete(room.key);
      }
      for (const row of listStates.all(workspaceId)) if (isInside(path, row.path)) deleteState.run(workspaceId, row.path);
    },
    accessRevoked(workspaceId, userId) {
      for (const room of rooms.values()) {
        if (room.workspaceId !== workspaceId) continue;
        for (const [ws, conn] of [...room.conns]) {
          if (conn.user.id === userId) {
            room.disconnect(ws);
            ws.close(CLOSE_CODES.forbidden, 'Your access to this workspace was removed');
          }
        }
      }
    },
  };

  function stats() {
    return {
      rooms: [...rooms.values()].map((r) => ({ key: r.key, participants: r.size, rejectedUpdates: r.rejectedUpdates })),
    };
  }

  function close() {
    server.off('upgrade', onUpgrade);
    for (const room of rooms.values()) {
      room.closeAll(CLOSE_CODES.shutdown, 'Server shutting down');
      room.destroy();
    }
    rooms.clear();
    wss.close();
  }

  return { rooms, hooks, stats, close, authorize, getRoom };
}
