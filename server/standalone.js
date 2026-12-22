// Standalone HTTP + WebSocket server for 晚风小城 · DUSKTOWN.
// Serves the built web client and the /__mp co-op room server from one port.
// Used by the Android app (embedded Node runtime) and for local runs:
//   node server/standalone.js --root dist --port 41730
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { attachMultiplayer, infoMiddleware } from './multiplayer.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = 41730;
const PORT_ATTEMPTS = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

// The Capacitor Node.js plugin provides a `bridge` module through NODE_PATH.
// Requiring it marks the runtime as ready for the native side.
function loadHostBridge() {
  const req = createRequire(import.meta.url);
  try {
    return req('bridge');
  } catch { /* not running inside the Android host */ }
  for (const dir of String(process.env.NODE_PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    try {
      return req(path.join(dir, 'bridge'));
    } catch { /* try next */ }
  }
  return null;
}

const hostBridge = loadHostBridge();

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) out.port = Number(argv[++i]);
    else if (arg.startsWith('--port=')) out.port = Number(arg.slice(7));
    else if (arg === '--host' && argv[i + 1]) out.host = argv[++i];
    else if (arg.startsWith('--host=')) out.host = arg.slice(7);
    else if (arg === '--root' && argv[i + 1]) out.root = argv[++i];
    else if (arg.startsWith('--root=')) out.root = arg.slice(7);
  }
  return out;
}

function resolveInsideRoot(root, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const normalized = path.posix.normalize(decoded.replace(/\\/g, '/'));
  const relative = normalized.replace(/^\/+/, '');
  if (!relative || relative === '.') return root;
  if (relative === '..' || relative.startsWith('../')) return null;
  const filePath = path.resolve(root, relative);
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (filePath !== root && !filePath.startsWith(rootPrefix)) return null;
  return filePath;
}

function sendStatus(res, status, text) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(text);
}

function serveStatic(root, req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendStatus(res, 405, 'Method Not Allowed');
    return;
  }
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    sendStatus(res, 400, 'Bad Request');
    return;
  }
  let filePath = resolveInsideRoot(root, pathname);
  if (!filePath) {
    sendStatus(res, 403, 'Forbidden');
    return;
  }
  fs.stat(filePath, (statError, stats) => {
    if (!statError && stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      fs.stat(filePath, (indexError, indexStats) => {
        if (indexError || !indexStats.isFile()) {
          sendStatus(res, 404, 'Not Found');
          return;
        }
        streamFile(filePath, pathname, indexStats, req, res);
      });
      return;
    }
    if (statError || !stats.isFile()) {
      sendStatus(res, 404, 'Not Found');
      return;
    }
    streamFile(filePath, pathname, stats, req, res);
  });
}

function streamFile(filePath, pathname, stats, req, res) {
  const ext = path.extname(filePath).toLowerCase();
  const immutable = pathname.startsWith('/assets/');
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', stats.size);
  res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) sendStatus(res, 500, 'Internal Server Error');
    else res.destroy();
  });
  stream.pipe(res);
}

export function createStandaloneServer({ root }) {
  const webRoot = path.resolve(root);
  const server = http.createServer((req, res) => {
    infoMiddleware(req, res, () => serveStatic(webRoot, req, res));
  });
  attachMultiplayer(server);
  return server;
}

function listen(server, host, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const env = process.env;
  const host = String(args.host || env.DUSKTOWN_HOST || '0.0.0.0');
  const startPort = Number(args.port || env.DUSKTOWN_PORT || DEFAULT_PORT) || DEFAULT_PORT;
  const root = args.root || env.DUSKTOWN_WEB_ROOT || path.resolve(HERE, '..');

  if (!fs.existsSync(path.join(root, 'index.html'))) {
    console.error(`[dusktown] web root has no index.html: ${path.resolve(root)}`);
    process.exit(1);
  }

  const server = createStandaloneServer({ root });
  let port = 0;
  for (let i = 0; i < PORT_ATTEMPTS; i++) {
    try {
      await listen(server, host, startPort + i);
      port = startPort + i;
      break;
    } catch (error) {
      if (error?.code !== 'EADDRINUSE') throw error;
    }
  }
  if (!port) {
    console.error(`[dusktown] no free port in ${startPort}-${startPort + PORT_ATTEMPTS - 1}`);
    process.exit(1);
  }
  console.log(`[dusktown] serving ${path.resolve(root)} on http://${host}:${port}`);
  try {
    hostBridge?.channel?.post('server-ready', port);
  } catch { /* host bridge optional */ }
}

// Android launches this file through a symlinked data directory, so argv[1]
// and import.meta.url can disagree after ESM resolves real paths. This file
// is only ever used as the process entry, so start unconditionally.
main().catch((error) => {
  console.error('[dusktown] failed to start:', error);
  process.exit(1);
});
