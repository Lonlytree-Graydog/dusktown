// Minimal RFC 6455 WebSocket server built on Node's http upgrade event.
// It intentionally implements only what the co-op room needs: text frames,
// fragmentation, ping/pong and close. No external dependencies.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE_BYTES = 1 << 20;

function encodeFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || '');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | (opcode & 0x0f);
  return Buffer.concat([header, data]);
}

class LiteSocket extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.closed = false;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentOpcode = 0;
    this.fragmentLength = 0;
    this.alive = true;
    this.missedPongs = 0;
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._onClose());
    socket.on('error', () => this._onClose());
    socket.setNoDelay?.(true);
  }

  _onClose() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }

  _onData(chunk) {
    if (this.closed) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (!this.closed && this._parseFrame()) { /* keep draining frames */ }
  }

  _parseFrame() {
    const buf = this.buffer;
    if (buf.length < 2) return false;
    const b0 = buf[0];
    const b1 = buf[1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let offset = 2;
    if (len === 126) {
      if (buf.length < offset + 2) return false;
      len = buf.readUInt16BE(offset);
      offset += 2;
    } else if (len === 127) {
      if (buf.length < offset + 8) return false;
      const big = buf.readBigUInt64BE(offset);
      offset += 8;
      if (big > BigInt(MAX_MESSAGE_BYTES)) {
        this.close(1009);
        return false;
      }
      len = Number(big);
    }
    if (len > MAX_MESSAGE_BYTES) {
      this.close(1009);
      return false;
    }
    let maskKey = null;
    if (masked) {
      if (buf.length < offset + 4) return false;
      maskKey = buf.subarray(offset, offset + 4);
      offset += 4;
    }
    if (buf.length < offset + len) return false;
    let payload = buf.subarray(offset, offset + len);
    if (masked && len > 0) {
      const copy = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) copy[i] = payload[i] ^ maskKey[i & 3];
      payload = copy;
    }
    this.buffer = buf.subarray(offset + len);
    this._handleFrame(fin, opcode, payload);
    return !this.closed && this.buffer.length >= 2;
  }

  _handleFrame(fin, opcode, payload) {
    if (opcode === 0x8) {
      this.close();
      return;
    }
    if (opcode === 0x9) {
      this._write(encodeFrame(0x0a, payload));
      return;
    }
    if (opcode === 0x0a) {
      this.alive = true;
      this.missedPongs = 0;
      return;
    }
    if (opcode === 0x0) {
      if (!this.fragmentOpcode) return;
      this.fragments.push(payload);
      this.fragmentLength += payload.length;
      if (this.fragmentLength > MAX_MESSAGE_BYTES) {
        this.close(1009);
        return;
      }
      if (fin) {
        const full = Buffer.concat(this.fragments);
        const op = this.fragmentOpcode;
        this.fragments = [];
        this.fragmentOpcode = 0;
        this.fragmentLength = 0;
        if (op === 0x1) this.emit('message', full.toString('utf8'));
      }
      return;
    }
    if (opcode === 0x1 || opcode === 0x2) {
      if (!fin) {
        this.fragmentOpcode = opcode;
        this.fragments = [payload];
        this.fragmentLength = payload.length;
        return;
      }
      if (opcode === 0x1) this.emit('message', payload.toString('utf8'));
    }
  }

  _write(buf) {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(buf);
    } catch {
      this._onClose();
    }
  }

  send(text) {
    this._write(encodeFrame(0x1, text));
  }

  ping(payload = Buffer.alloc(0)) {
    this._write(encodeFrame(0x9, payload));
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
    try {
      this.socket.destroy();
    } catch { /* ignore */ }
  }

  close(code = 1000) {
    if (this.closed) return;
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code, 0);
    try {
      this.socket.write(encodeFrame(0x8, payload));
    } catch { /* socket already gone */ }
    this.closed = true;
    this.emit('close');
    try {
      this.socket.end();
    } catch { /* ignore */ }
  }
}

export function attachWebSocketServer(httpServer, {
  path = '/__mp',
  onConnection,
  heartbeatMs = 5000,
  maxMissedPongs = 2,
} = {}) {
  const sockets = new Set();
  const handler = (req, socket) => {
    let pathname = '';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      return;
    }
    // Leave every other upgrade path (including Vite's HMR socket) alone.
    if (pathname !== path) return;
    // Browsers always send Origin on WebSocket handshakes. Rejecting a
    // cross-origin page stops other websites open in the host's browser from
    // reaching the LAN room server. Non-browser clients omit Origin.
    const originHeader = req.headers.origin;
    if (originHeader) {
      let originHost = '';
      try {
        originHost = new URL(String(originHeader)).host.toLowerCase();
      } catch { /* malformed origin */ }
      const host = String(req.headers.host || '').toLowerCase();
      if (!originHost || !host || originHost !== host) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        socket.destroy();
        return;
      }
    }
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    if (!key || upgrade !== 'websocket') {
      socket.destroy();
      return;
    }
    const accept = createHash('sha1').update(key + GUID).digest('base64');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n'));
    const ws = new LiteSocket(socket);
    sockets.add(ws);
    ws.once('close', () => sockets.delete(ws));
    onConnection?.(ws, req);
  };
  httpServer.on('upgrade', handler);

  // Browsers answer protocol ping frames automatically even when the tab is
  // in the background, so a missing pong means the peer is really gone.
  let heartbeat = null;
  if (heartbeatMs > 0) {
    heartbeat = setInterval(() => {
      for (const ws of [...sockets]) {
        if (ws.closed) {
          sockets.delete(ws);
          continue;
        }
        if (ws.alive) {
          ws.alive = false;
          ws.missedPongs = 0;
          ws.ping();
          continue;
        }
        ws.missedPongs += 1;
        if (ws.missedPongs >= maxMissedPongs) {
          ws.destroy();
        } else {
          ws.ping();
        }
      }
    }, heartbeatMs);
    heartbeat.unref?.();
  }

  return () => {
    httpServer.off('upgrade', handler);
    if (heartbeat) clearInterval(heartbeat);
    for (const ws of [...sockets]) ws.destroy();
    sockets.clear();
  };
}
