// A very small Chrome DevTools Protocol client.
// Node >= 22 gives us a global WebSocket, so MIRAGE ships with zero dependencies.

export class CDP {
  static async connect(wsUrl, { timeout = 10_000 } = {}) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`CDP WebSocket timeout: ${wsUrl}`)), timeout);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener('error', (event) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${event?.message || 'connection failed'}`));
      }, { once: true });
    });
    return new CDP(ws);
  }

  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    this.lastError = null;
    ws.addEventListener('message', (event) => this._onMessage(event));
    ws.addEventListener('close', () => this._onClose());
    ws.addEventListener('error', (event) => { this.lastError = event?.message || 'websocket error'; });
  }

  _onMessage(event) {
    let message;
    try {
      const raw = typeof event.data === 'string' ? event.data : String(event.data);
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message.id) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message || JSON.stringify(message.error)}`));
      else pending.resolve(message.result);
      return;
    }
    if (message.method) {
      const handlers = this.listeners.get(message.method);
      if (!handlers) return;
      for (const handler of [...handlers]) {
        try { handler(message.params || {}); } catch (err) { this.lastError = err; }
      }
    }
  }

  _onClose() {
    this.closed = true;
    for (const pending of this.pending.values()) pending.reject(new Error('CDP connection closed'));
    this.pending.clear();
  }

  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error(`CDP closed before ${method}`));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(handler);
    return () => this.off(method, handler);
  }

  off(method, handler) {
    const set = this.listeners.get(method);
    if (set) { set.delete(handler); if (!set.size) this.listeners.delete(method); }
  }

  waitForEvent(method, timeout = 15_000) {
    return new Promise((resolve, reject) => {
      let timer;
      const off = this.on(method, (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      });
      timer = setTimeout(() => {
        off();
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeout);
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try { this.ws.close(); } catch { /* ignore */ }
    for (const pending of this.pending.values()) pending.reject(new Error('CDP connection closed'));
    this.pending.clear();
  }
}
