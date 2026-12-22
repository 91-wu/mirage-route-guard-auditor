// MIRAGE demo theatre.
// A deliberately vulnerable (and optionally hardened) Vue 3 + Vue Router SPA,
// plus a tiny JSON API. It exists so the auditor has something to look at.
//
//   node demo/server.mjs --mode vulnerable --port 4173
//   node demo/server.mjs --mode hardened   --port 4173
//
// Authorized testing / education only. This is a lab, not production code.

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.join(HERE, 'app');
const VENDOR_DIR = path.join(HERE, 'vendor');
const COOKIE = 'mirage_sid';
const MODES = new Set(['vulnerable', 'hardened']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
};

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Mirage-Mode': res.mirageMode,
    ...extraHeaders,
  });
  res.end(body);
}

export function createDemoServer({ mode = 'vulnerable', host = '127.0.0.1', port = 4173 } = {}) {
  if (!MODES.has(mode)) throw new Error(`Unknown demo mode: ${mode}`);
  const sessions = new Map();
  let resolvedPort = port;

  const currentSession = (req) => {
    const sid = parseCookies(req.headers.cookie || '')[COOKIE];
    if (!sid) return null;
    const session = sessions.get(sid);
    return session ? { sid, ...session } : null;
  };

  const requireRole = (req, res, role) => {
    const session = currentSession(req);
    if (!session) { sendJson(res, 401, { ok: false, error: 'unauthenticated' }); return null; }
    if (role && session.role !== role) { sendJson(res, 403, { ok: false, error: 'forbidden' }); return null; }
    return session;
  };

  const server = http.createServer(async (req, res) => {
    res.mirageMode = mode;
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = decodeURIComponent(url.pathname);

      if (pathname.startsWith('/api/')) {
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method-not-allowed' }); return; }

        if (pathname === '/api/login') {
          const role = url.searchParams.get('role') === 'admin' ? 'admin' : 'guest';
          const user = role === 'admin' ? 'alice' : 'bob';
          const sid = crypto.randomBytes(18).toString('hex');
          sessions.set(sid, { role, user });
          sendJson(res, 200, { ok: true, role, user, mode }, {
            'Set-Cookie': `${COOKIE}=${sid}; HttpOnly; SameSite=Lax; Path=/`,
          });
          return;
        }

        if (pathname === '/api/logout') {
          const sid = parseCookies(req.headers.cookie || '')[COOKIE];
          if (sid) sessions.delete(sid);
          sendJson(res, 200, { ok: true }, {
            'Set-Cookie': `${COOKIE}=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/`,
          });
          return;
        }

        if (pathname === '/api/session') {
          const session = currentSession(req);
          if (!session) { sendJson(res, 401, { ok: false, error: 'unauthenticated' }); return; }
          sendJson(res, 200, { ok: true, role: session.role, user: session.user, mode });
          return;
        }

        if (pathname === '/api/admin') {
          // Vulnerable: a route guard is the only door guard; the API forgot its ticket check.
          if (mode === 'hardened') {
            const session = requireRole(req, res, 'admin');
            if (!session) return;
          }
          sendJson(res, 200, {
            entry: 'MIRAGE_ADMIN',
            message: 'The admin ledger. It was never locked in the vulnerable mode.',
            mode,
          });
          return;
        }

        if (pathname === '/api/vault') {
          // Always server-protected: proves a guard bypass can be UI-only.
          const session = requireRole(req, res, 'admin');
          if (!session) return;
          sendJson(res, 200, { entry: 'MIRAGE_VAULT', message: 'The vault hums softly.', mode });
          return;
        }

        if (pathname === '/api/omega') {
          // Vulnerable: unguarded route + unguarded API.
          if (mode === 'hardened') {
            const session = requireRole(req, res, null);
            if (!session) return;
          }
          sendJson(res, 200, { entry: 'MIRAGE_OMEGA', message: 'A door that was never on the playbill.', mode });
          return;
        }

        if (pathname === '/api/dream') {
          // Server-protected in both modes. The dream persona is about fail-open guards.
          const session = requireRole(req, res, null);
          if (!session) return;
          sendJson(res, 200, { entry: 'MIRAGE_DREAM', message: 'The ledger has been dreaming.', mode });
          return;
        }

        sendJson(res, 404, { ok: false, error: 'not-found' });
        return;
      }

      // Static files (vendor + app shell assets).
      const staticPrefix = pathname.startsWith('/vendor/') ? '/vendor/' : '/';
      let baseDir = staticPrefix === '/vendor/' ? VENDOR_DIR : APP_DIR;
      let relative = staticPrefix === '/vendor/' ? pathname.slice('/vendor/'.length) : pathname.slice(1);
      if (relative.includes('..') || path.isAbsolute(relative)) { sendJson(res, 400, { ok: false, error: 'bad-path' }); return; }
      const hasExtension = path.extname(relative) !== '';
      if (hasExtension && relative !== '') {
        const filePath = path.join(baseDir, relative);
        try {
          const body = await readFile(filePath);
          const mime = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
          res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
          res.end(body);
          return;
        } catch {
          // fall through to the SPA shell? no — a missing asset should be a real 404
          sendJson(res, 404, { ok: false, error: 'asset-not-found' });
          return;
        }
      }

      // SPA history fallback: every non-API, non-asset route gets the same shell.
      // The mode is injected before app.js so both the guard and the login page know.
      let html = await readFile(path.join(APP_DIR, 'index.html'), 'utf8');
      html = html.replace('<!--MIRAGE_MODE-->', `<script>window.__MIRAGE_DEMO__ = ${JSON.stringify({ mode })};</script>`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(html);
    } catch (err) {
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'internal', detail: String(err?.message || err) });
      else res.end();
    }
  });

  return {
    server,
    mode,
    sessions,
    get url() { return `http://${host}:${resolvedPort}`; },
    get port() { return resolvedPort; },
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          resolvedPort = server.address().port;
          resolve(this);
        });
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

export async function startDemoServer(options = {}) {
  const demo = createDemoServer(options);
  await demo.listen();
  return demo;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const arg = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const mode = arg('--mode', 'vulnerable');
  const port = Number(arg('--port', '4173'));
  const host = arg('--host', '127.0.0.1');
  const demo = await startDemoServer({ mode, port, host });
  console.log(`\n  MIRAGE THEATRE  ·  ${mode.toUpperCase()}\n  ${demo.url}\n`);
  console.log('  Doors: /admin /vault /dream /omega   (the last two are not on the playbill)');
  console.log('  Sign in: /api/login?role=guest or /api/login?role=admin');
  console.log('\n  Press Ctrl+C to close the theatre.\n');
  const shutdown = async () => { await demo.close(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
