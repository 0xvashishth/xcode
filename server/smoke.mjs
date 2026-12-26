import http from 'node:http';
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { createApp } from '/workspace/xcode-main/server/src/app.js';

const app = createApp({ config: { tmpDir: '/tmp/xc-tmp', clientDist: '/x' } });
const server = http.createServer(app);
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const collab = app.locals.attachCollab(server, { persistDelayMs: 50, log: console.log });
const { auth, workspaces } = app.locals.services;

const alice = auth.signup({ username: 'alice', email: 'a@x.io', password: 'password123' });
const bob = auth.signup({ username: 'bob', email: 'b@x.io', password: 'password123' });
const ws = workspaces.create(alice.user.id, { name: 'Shared', template: 'python' });
workspaces.share(alice.user.id, ws.id, { user: 'bob', role: 'viewer' });

/** Minimal y-websocket-compatible client. */
function client(token, role) {
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  const sock = new WebSocket(`ws://localhost:${port}/api/collab?workspace=${ws.id}&path=main.py&token=${token}`);
  const notices = [];
  const sendEnc = (enc) => sock.send(encoding.toUint8Array(enc));
  sock.on('message', (data) => {
    const decoder = decoding.createDecoder(new Uint8Array(data));
    const type = decoding.readVarUint(decoder);
    if (type === 0) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 0);
      syncProtocol.readSyncMessage(decoder, enc, doc, sock);
      if (encoding.length(enc) > 1) sendEnc(enc);
    } else if (type === 1) awarenessProtocol.applyAwarenessUpdate(awareness, decoding.readVarUint8Array(decoder), sock);
    else if (type === 9) notices.push(JSON.parse(decoding.readVarString(decoder)));
  });
  doc.on('update', (update, origin) => {
    if (origin === sock) return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, 0);
    syncProtocol.writeUpdate(enc, update);
    sendEnc(enc);
  });
  const open = new Promise((r) => sock.on('open', () => { const enc = encoding.createEncoder(); encoding.writeVarUint(enc, 0); syncProtocol.writeSyncStep1(enc, doc); sendEnc(enc); r(); }));
  return { doc, sock, awareness, notices, open, text: () => doc.getText('content').toString(), role };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const a = client(alice.token, 'editor'); const b = client(bob.token, 'viewer');
await Promise.all([a.open, b.open]); await sleep(150);
console.log('initial synced:', a.text().startsWith('from utils'), b.text() === a.text());
a.doc.getText('content').insert(0, '# alice was here\n'); await sleep(150);
console.log('bob sees alice edit:', b.text().startsWith('# alice was here'));
b.doc.getText('content').insert(0, 'BOB HACK\n'); await sleep(150);
console.log('alice unaffected by viewer:', !a.text().includes('BOB HACK'), 'notices to bob:', b.notices.map(n => n.type));
await sleep(100);
console.log('persisted to files:', workspaces.readFile(alice.user.id, ws.id, 'main.py').content.startsWith('# alice was here'));
console.log('stats:', JSON.stringify(collab.stats()));
// REST save while room open -> propagates
workspaces.saveFile(alice.user.id, ws.id, { path: 'main.py', content: 'print("rest")' }); await sleep(150);
console.log('rest save propagated to alice:', a.text() === 'print("rest")');
// unauthorized
const bad = new WebSocket(`ws://localhost:${port}/api/collab?workspace=${ws.id}&path=main.py&token=nope`);
bad.on('error', (e) => console.log('anon rejected:', e.message));
await sleep(100);
a.sock.close(); b.sock.close(); await sleep(100);
console.log('rooms after leave:', collab.rooms.size, '| collab_docs rows:', app.locals.db.prepare('select count(*) n from collab_docs').get().n);
collab.close(); server.close(); app.locals.db.close();
