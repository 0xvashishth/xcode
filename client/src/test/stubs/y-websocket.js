/* Test double for y-websocket: a provider whose connection lifecycle tests drive by hand. */
import * as awarenessProtocol from 'y-protocols/awareness';

export const __providers = [];

export class WebsocketProvider {
  constructor(url, room, doc, options = {}) {
    this.url = url;
    this.room = room;
    this.doc = doc;
    this.options = options;
    this.awareness = new awarenessProtocol.Awareness(doc);
    this.messageHandlers = [];
    this.wsconnected = false;
    this.listeners = {};
    this.destroyed = false;
    this.disconnected = false;
    __providers.push(this);
  }
  on(event, cb) {
    (this.listeners[event] ??= []).push(cb);
  }
  emit(event, args = []) {
    (this.listeners[event] ?? []).forEach((cb) => cb(...args));
  }
  disconnect() {
    this.disconnected = true;
    this.wsconnected = false;
  }
  destroy() {
    this.destroyed = true;
    this.awareness.destroy();
  }
  /* ── test helpers ── */
  __connect({ text } = {}) {
    this.wsconnected = true;
    this.emit('status', [{ status: 'connected' }]);
    if (text !== undefined) {
      const ytext = this.doc.getText('content');
      this.doc.transact(() => {
        ytext.delete(0, ytext.length);
        ytext.insert(0, text);
      }, 'remote');
    }
    this.emit('sync', [true]);
  }
  __close(code) {
    this.wsconnected = false;
    this.emit('connection-close', [{ code }, this]);
    this.emit('status', [{ status: 'disconnected' }]);
  }
  __remoteEdit(fn) {
    this.doc.transact(() => fn(this.doc.getText('content')), 'remote');
  }
  __peerJoin(clientId, user) {
    this.awareness.states.set(clientId, { user });
    this.awareness.emit('change', [{ added: [clientId], updated: [], removed: [] }, 'remote']);
  }
}
