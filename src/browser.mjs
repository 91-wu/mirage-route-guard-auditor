// Browser harness: launch a local Chromium-family browser, attach over CDP,
// and provide the handful of operations MIRAGE's personas need.
//
// Zero dependencies: Node's built-in WebSocket + fetch are enough.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CDP } from './cdp.mjs';
import { sleep } from './util.mjs';

const PREINIT = `(() => {
  try {
    const M = (window.__MIRAGE__ = {
      storage: [],
      history: [],
      fetches: [],
      startedAt: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(),
    });
    const push = (arr, item, cap) => { if (arr.length < cap) arr.push(item); };
    const kindOf = (obj) => {
      try { return obj === window.localStorage ? 'local' : obj === window.sessionStorage ? 'session' : 'other'; } catch (e) { return 'other'; }
    };
    const proto = Storage.prototype;
    for (const op of ['getItem', 'setItem', 'removeItem']) {
      const original = proto[op];
      if (typeof original !== 'function') continue;
      proto[op] = function (key, value) {
        try { push(M.storage, [kindOf(this), String(key), op], 500); } catch (e) {}
        return original.apply(this, arguments);
      };
    }
    try {
      const originalClear = proto.clear;
      proto.clear = function () {
        try { push(M.storage, [kindOf(this), '*', 'clear'], 500); } catch (e) {}
        return originalClear.apply(this, arguments);
      };
    } catch (e) {}
    for (const op of ['pushState', 'replaceState']) {
      const original = history[op];
      if (typeof original !== 'function') continue;
      history[op] = function (state, title, url) {
        try { push(M.history, [op, String(url == null ? '' : url)], 100); } catch (e) {}
        return original.apply(this, arguments);
      };
    }
    try {
      const originalFetch = window.fetch;
      if (typeof originalFetch === 'function') {
        window.fetch = function (input, init) {
          try {
            const url = typeof input === 'string' ? input : ((input && input.url) || '');
            push(M.fetches, [String(url), (init && init.method) || (input && input.method) || 'GET'], 200);
          } catch (e) {}
          return originalFetch.apply(this, arguments);
        };
      }
    } catch (e) {}
  } catch (e) {}
})();`;

const WINDOWS_BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
];

const OTHER_BROWSERS = process.platform === 'darwin'
  ? [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]
  : [
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium',
    ];

export function findBrowser(explicit) {
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`Browser not found: ${explicit}`);
    return explicit;
  }
  if (process.env.MIRAGE_BROWSER && existsSync(process.env.MIRAGE_BROWSER)) return process.env.MIRAGE_BROWSER;
  const candidates = process.platform === 'win32' ? WINDOWS_BROWSERS : OTHER_BROWSERS;
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  throw new Error(
    'No Chromium-family browser found. Install Edge/Chrome or pass --browser <path> ' +
    '(or set MIRAGE_BROWSER).'
  );
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForEndpoint(url, timeoutMs) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return await res.json();
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await sleep(170);
  }
  throw new Error(`Browser did not expose ${url} in ${timeoutMs}ms${lastError ? ` (${lastError.message})` : ''}`);
}

export async function launchBrowser({ headed = false, browserPath = null, verbose = false, args = [], trackOrigin = null, settleMs = 420, markerSelector, markerAttribute } = {}) {
  const executable = findBrowser(browserPath);
  const port = await getFreePort();
  const profileDir = await mkdtemp(path.join(tmpdir(), 'mirage-profile-'));
  const envArgs = (process.env.MIRAGE_BROWSER_ARGS || '').split(/\s+/).filter(Boolean);
  const browserArgs = [
    ...(headed ? [] : ['--headless=new']),
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--disable-default-apps',
    '--mute-audio',
    '--hide-scrollbars',
    '--window-size=1440,1000',
    '--disable-features=Translate,MediaRouter,OptimizationHints',
    ...envArgs,
    ...args,
    'about:blank',
  ];

  if (verbose) console.error(`[mirage] launching ${executable}`);
  const child = spawn(executable, browserArgs, { stdio: 'ignore', windowsHide: true });
  let exited = false;
  child.once('exit', () => { exited = true; });

  const killChild = async () => {
    if (exited) return;
    try {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      } else {
        child.kill('SIGTERM');
      }
    } catch { /* ignore */ }
    await sleep(220);
    try { if (!child.killed) child.kill('SIGKILL'); } catch { /* ignore */ }
  };

  let versionInfo;
  try {
    versionInfo = await waitForEndpoint(`http://127.0.0.1:${port}/json/version`, 20_000);
  } catch (err) {
    await killChild();
    try { await rm(profileDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 150 }); } catch { /* ignore */ }
    throw new Error(
      `Could not start the browser debugging endpoint. ${err.message}\n` +
      'If you are inside a restricted sandbox, run MIRAGE from a normal terminal (or grant the browser process permission to create local IPC pipes).'
    );
  }

  // Locate a page target. Some Chromium versions do not open about:blank as a
  // page target until asked, so /json/new is a useful fallback.
  let targets = [];
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) targets = await res.json();
    } catch { /* retry */ }
    if (targets.some((t) => t.type === 'page')) break;
    await sleep(150);
  }
  let pageTarget = targets.find((t) => t.type === 'page' && t.url === 'about:blank') || targets.find((t) => t.type === 'page');
  if (!pageTarget) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
      if (res.ok) pageTarget = await res.json();
    } catch { /* fall through */ }
  }
  if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
    await killChild();
    throw new Error('Browser started but no page target was available to attach to.');
  }

  let cdp;
  let page;
  try {
    cdp = await CDP.connect(pageTarget.webSocketDebuggerUrl);
    page = new StagePage(cdp, { settleMs, trackOrigin, markerSelector, markerAttribute, verbose });
    await page.init();
  } catch (err) {
    try { cdp?.close(); } catch { /* ignore */ }
    await killChild();
    throw err;
  }

  return {
    page,
    cdp,
    child,
    profileDir,
    port,
    executable,
    version: versionInfo?.Browser || 'Chromium',
    async close() {
      try { page?.close(); } catch { /* ignore */ }
      try { cdp?.close(); } catch { /* ignore */ }
      await killChild();
      await sleep(150);
      try { await rm(profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 180 }); } catch { /* ignore */ }
    },
  };
}

export class StagePage {
  constructor(cdp, options = {}) {
    this.cdp = cdp;
    this.settleMs = Number(options.settleMs ?? 420);
    this.markerSelector = options.markerSelector || '[data-mirage-route]';
    this.markerAttribute = options.markerAttribute || 'data-mirage-route';
    this.verbose = Boolean(options.verbose);
    this.trackOrigin = options.trackOrigin || null;
    this.inFlight = new Set();
    this.responded = new Set();
    this.inFlightUrls = new Map();
    this.lastNetworkActivity = Date.now();
    this.lastException = null;
    this.fault = { active: false, mode: 'status-500', count: 0 };
    this._onFault = (params) => this._handleFault(params);
    this.connected = false;
  }

  async init() {
    if (this.connected) return;
    await this.cdp.send('Page.enable');
    await this.cdp.send('Runtime.enable');
    await this.cdp.send('Network.enable');
    await this.cdp.send('DOMStorage.enable');
    await this.cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PREINIT });

    this.cdp.on('Network.requestWillBeSent', (params) => {
      // Browsers make plenty of background requests (sync, updates, telemetry).
      // Only the target origin should be allowed to hold the network-idle gate.
      if (this.trackOrigin && params.request?.url && !params.request.url.startsWith(this.trackOrigin)) return;
      if (params.requestId) {
        this.inFlight.add(params.requestId);
        this.responded.delete(params.requestId);
        this.inFlightUrls.set(params.requestId, params.request?.url || '?');
      }
      this.lastNetworkActivity = Date.now();
    });
    this.cdp.on('Network.responseReceived', (params) => {
      if (this.inFlight.has(params.requestId)) {
        this.responded.add(params.requestId);
        this.lastNetworkActivity = Date.now();
      }
    });
    this.cdp.on('Network.dataReceived', (params) => {
      if (this.inFlight.has(params.requestId)) this.lastNetworkActivity = Date.now();
    });
    const finish = (params) => {
      this.inFlightUrls.delete(params.requestId);
      this.responded.delete(params.requestId);
      if (this.inFlight.delete(params.requestId)) this.lastNetworkActivity = Date.now();
    };
    this.cdp.on('Network.loadingFinished', finish);
    this.cdp.on('Network.loadingFailed', finish);
    this.cdp.on('Runtime.exceptionThrown', (params) => {
      const d = params.exceptionDetails || {};
      this.lastException = {
        text: d.text || d.exception?.description || 'page exception',
        url: d.url || null,
        line: d.lineNumber ?? null,
      };
    });
    this.cdp.on('Fetch.requestPaused', this._onFault);
    this.connected = true;
  }

  async send(method, params) {
    return this.cdp.send(method, params);
  }

  _handleFault(params) {
    if (!this.fault.active) {
      this.cdp.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {});
      return;
    }
    this.fault.count += 1;
    if (this.fault.mode === 'network-error') {
      this.cdp.send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' }).catch(() => {});
      return;
    }
    const body = Buffer.from(JSON.stringify({ ok: false, error: 'mirage-fault' })).toString('base64');
    this.cdp.send('Fetch.fulfillRequest', {
      requestId: params.requestId,
      responseCode: 500,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Cache-Control', value: 'no-store' },
      ],
      body,
    }).catch(() => {});
  }

  async startFaults({ authEndpoints = [], mode = 'status-500' } = {}) {
    this.fault.active = true;
    this.fault.mode = mode;
    this.fault.count = 0;
    const patterns = authEndpoints.map((ep) => ({ urlPattern: `*${ep}*`, requestStage: 'Request' }));
    await this.cdp.send('Fetch.enable', { patterns });
  }

  setFaultMode(mode) {
    this.fault.mode = mode;
    this.fault.count = 0;
  }

  async stopFaults() {
    this.fault.active = false;
    try { await this.cdp.send('Fetch.disable'); } catch { /* ignore */ }
  }

  async waitForNetworkIdle({ quietMs = 180, maxMs = 2400 } = {}) {
    const started = Date.now();
    while (Date.now() - started < maxMs) {
      // A request whose response headers have arrived is no longer holding up
      // the page, even if the app never reads the body (a common pattern for
      // 401 checks). Wait for headers, then for a quiet period plus settleMs.
      let awaitingHeaders = 0;
      for (const id of this.inFlight) if (!this.responded.has(id)) awaitingHeaders += 1;
      if (awaitingHeaders === 0 && Date.now() - this.lastNetworkActivity >= quietMs) return true;
      await sleep(55);
    }
    return false;
  }

  async navigate(url, { timeout = 12_000 } = {}) {
    // Requests from the previous page are irrelevant to the new measurement.
    this.inFlight.clear();
    this.responded.clear();
    this.inFlightUrls.clear();
    this.lastNetworkActivity = Date.now();
    const t0 = Date.now();
    const load = this.cdp.waitForEvent('Page.loadEventFired', timeout).catch(() => null);
    let result;
    try {
      result = await this.cdp.send('Page.navigate', { url });
    } catch (err) {
      result = { errorText: String(err.message || err) };
    }
    if (result?.errorText) {
      await sleep(Math.min(this.settleMs, 300));
      if (this.verbose) console.error(`[mirage] nav ${url} error=${result.errorText}`);
      return { errorText: result.errorText };
    }
    await load;
    const tLoad = Date.now();
    await this.waitForNetworkIdle();
    const tIdle = Date.now();
    await sleep(this.settleMs);
    if (this.verbose) {
      console.error(
        `[mirage] nav ${url} load=${tLoad - t0}ms idle=${tIdle - tLoad}ms settle=${Date.now() - tIdle}ms ` +
        `inFlight=${this.inFlight.size} responded=${this.responded.size}${this.inFlight.size ? ' ' + [...this.inFlightUrls.values()].slice(0, 4).join(', ') : ''}`
      );
    }
    return { errorText: result?.errorText || null };
  }

  async evaluate(expression) {
    const res = await this.cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails;
      throw new Error(`Page evaluation failed: ${detail.text || detail.exception?.description || 'unknown error'}`);
    }
    return res.result?.value;
  }

  async getRoutes() {
    const expression = `(() => {
      const findApp = () => {
        for (const el of document.querySelectorAll('#app, #root, [data-v-app], body > div')) {
          if (el && el.__vue_app__) return el.__vue_app__;
        }
        return null;
      };
      const app = findApp();
      const router = app && app.config && app.config.globalProperties ? app.config.globalProperties.$router : null;
      const links = [];
      try {
        for (const a of document.querySelectorAll('a[href]')) {
          const href = a.getAttribute('href');
          if (href && !/^https?:\\/\\//i.test(href) && href.startsWith('/')) links.push(href);
        }
      } catch (e) {}
      if (!router) return { ok: false, routes: [], links, current: null };
      let current = null;
      try { current = router.currentRoute && router.currentRoute.value ? router.currentRoute.value.fullPath : null; } catch (e) {}
      const routes = [];
      for (const r of router.getRoutes()) {
        let meta = {};
        try { meta = JSON.parse(JSON.stringify(r.meta || {})); } catch (e) { meta = {}; }
        routes.push({
          path: r.path,
          name: typeof r.name === 'string' ? r.name : null,
          meta,
          redirect: typeof r.redirect === 'string' ? r.redirect : null,
        });
      }
      return { ok: true, routes, links, current };
    })()`;
    return this.evaluate(expression);
  }

  async snapshot() {
    const selector = JSON.stringify(this.markerSelector);
    const attr = JSON.stringify(this.markerAttribute);
    return this.evaluate(`(() => {
      let route = null;
      try {
        for (const el of document.querySelectorAll('#app, #root, [data-v-app], body > div')) {
          if (el && el.__vue_app__) {
            const router = el.__vue_app__.config?.globalProperties?.$router;
            route = router?.currentRoute?.value || null;
            if (route) break;
          }
        }
      } catch (e) {}
      const m = window.__MIRAGE__ || {};
      let markerEl = null;
      try { markerEl = document.querySelector(${selector}); } catch (e) {}
      return {
        href: location.href,
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
        marker: markerEl ? markerEl.getAttribute(${attr}) : null,
        routerPath: route ? route.path : null,
        matchedPath: route && route.matched && route.matched.length ? route.matched[route.matched.length - 1].path : null,
        fullPath: route ? route.fullPath : null,
        meta: route ? (() => { try { return JSON.parse(JSON.stringify(route.meta || {})); } catch (e) { return null; } })() : null,
        title: document.title,
        storageAccess: Array.isArray(m.storage) ? m.storage.slice(-120) : [],
        history: Array.isArray(m.history) ? m.history.slice(-40) : [],
        fetches: Array.isArray(m.fetches) ? m.fetches.slice(-60) : [],
        readyState: document.readyState,
        exception: window.__MIRAGE_LAST_EXCEPTION__ || null,
      };
    })()`);
  }

  async resetContext(origin) {
    try { await this.cdp.send('Network.clearBrowserCookies'); } catch { /* ignore */ }
    try { await this.cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' }); } catch { /* ignore */ }
    for (const isLocalStorage of [true, false]) {
      try {
        await this.cdp.send('DOMStorage.clear', { storageId: { securityOrigin: origin, isLocalStorage } });
      } catch { /* ignore */ }
    }
  }

  async setLocalStorage(origin, items = {}) {
    for (const [key, value] of Object.entries(items || {})) {
      try {
        await this.cdp.send('DOMStorage.setDOMStorageItem', {
          storageId: { securityOrigin: origin, isLocalStorage: true },
          key: String(key),
          value: String(value),
        });
      } catch (err) {
        throw new Error(`Could not set localStorage key ${key}: ${err.message}`);
      }
    }
  }

  async setCookies(origin, cookies = []) {
    for (const cookie of cookies || []) {
      try {
        await this.cdp.send('Network.setCookie', {
          name: String(cookie.name),
          value: String(cookie.value ?? ''),
          url: origin + '/',
          path: cookie.path || '/',
          httpOnly: Boolean(cookie.httpOnly),
          secure: Boolean(cookie.secure),
          sameSite: cookie.sameSite || 'Lax',
        });
      } catch (err) {
        if (this.verbose) console.error(`[mirage] cookie set failed (${cookie.name}): ${err.message}`);
      }
    }
  }

  async applyState(origin, state = {}) {
    await this.resetContext(origin);
    if (state.localStorage && typeof state.localStorage === 'object') {
      await this.setLocalStorage(origin, state.localStorage);
    }
    if (state.cookies && Array.isArray(state.cookies)) {
      await this.setCookies(origin, state.cookies);
    }
  }

  async screenshot(filePath) {
    const res = await this.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const buffer = Buffer.from(res.data, 'base64');
    await writeFile(filePath, buffer);
    return filePath;
  }

  close() {
    try { this.cdp.off('Fetch.requestPaused', this._onFault); } catch { /* ignore */ }
    this.connected = false;
  }
}
