/** Minimal y-websocket-compatible test client (mirrors what y-websocket does in the browser). */
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function connectClient(url, { token, workspace, path }) {
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  const query = new URLSearchParams({ workspace: String(workspace), path, ...(token ? { token } : {}) });
  const sock = new WebSocket(`${url}?${query}`);
  const notices = [];
  const closed = new Promise((resolve) => sock.on('close', (code, reason) => resolve({ code, reason: reason.toString() })));
  const failed = new Promise((resolve) => sock.on('error', (error) => resolve(error)));
  const sendEncoder = (enc) => sock.readyState === WebSocket.OPEN && sock.send(encoding.toUint8Array(enc));

  sock.on('message', (data) => {
    const decoder = decoding.createDecoder(new Uint8Array(data));
    const type = decoding.readVarUint(decoder);
    if (type === 0) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 0);
      syncProtocol.readSyncMessage(decoder, enc, doc, sock);
      if (encoding.length(enc) > 1) sendEncoder(enc);
    } else if (type === 1) {
      awarenessProtocol.applyAwarenessUpdate(awareness, decoding.readVarUint8Array(decoder), sock);
    } else if (type === 9) {
      notices.push(JSON.parse(decoding.readVarString(decoder)));
    }
  });
  doc.on('update', (update, origin) => {
    if (origin === sock) return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, 0);
    syncProtocol.writeUpdate(enc, update);
    sendEncoder(enc);
  });
  awareness.on('update', ({ added, updated, removed }, origin) => {
    if (origin === sock) return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, 1);
    encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(awareness, added.concat(updated, removed)));
    sendEncoder(enc);
  });
  const open = new Promise((resolve, reject) => {
    sock.on('open', () => {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 0);
      syncProtocol.writeSyncStep1(enc, doc);
      sendEncoder(enc);
      resolve();
    });
    sock.on('error', reject);
  });
  open.catch(() => {}); // callers that expect a failure await `failed` instead

  return {
    doc,
    sock,
    awareness,
    notices,
    open,
    closed,
    failed,
    text: () => doc.getText('content').toString(),
    insert: (index, str) => doc.getText('content').insert(index, str),
    queryAwareness: () => {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 3);
      sendEncoder(enc);
    },
    sendRaw: (bytes) => sock.send(bytes),
    destroy: () => {
      awareness.destroy();
      doc.destroy();
      if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) sock.close();
    },
  };
}
