import { readFile } from 'node:fs/promises';
import { isLocalHost, normalizePath, normalizeRouteList } from './util.mjs';

export const ALL_ACTS = ['ghost', 'mimic', 'mirage', 'dream', 'phantom'];
export const ALLOWED_HOSTS_DEFAULT = ['127.0.0.1', 'localhost', '::1'];
export const DEFAULT_MIMIC_VALUES = [
  '{"role":"admin"}',
  '{"user":"mirage","role":"admin"}',
  'admin',
  'true',
  '1',
];

function mergeArray(a, b) {
  return [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
}

function normalizeEndpoint(ep) {
  if (typeof ep === 'string') return { url: ep, method: 'GET', sensitive: [], expectedProtected: true };
  if (!ep || typeof ep !== 'object' || !ep.url) return null;
  return {
    ...ep,
    url: String(ep.url),
    method: String(ep.method || 'GET').toUpperCase(),
    sensitive: Array.isArray(ep.sensitive) ? ep.sensitive.map(String) : [],
    expectedProtected: ep.expectedProtected !== false,
  };
}

export function defaultConfig() {
  return {
    target: null,
    mode: 'audit',
    scope: { allowHosts: [...ALLOWED_HOSTS_DEFAULT], authorized: false },
    publicRoutes: ['/', '/login'],
    protectedRoutes: [],
    ignoreRoutes: [],
    routes: [],
    routeGuards: {},
    markerSelector: '[data-mirage-route]',
    markerAttribute: 'data-mirage-route',
    settleMs: 420,
    maxVariants: 8,
    acts: [...ALL_ACTS],
    mimic: { keys: [], values: [...DEFAULT_MIMIC_VALUES], states: [] },
    dream: { authEndpoints: ['/api/session'], faults: ['status-500', 'network-error'] },
    routeApis: {},
    apiEndpoints: [],
    notes: [],
  };
}

export async function loadConfigFile(filePath) {
  const text = await readFile(filePath, 'utf8');
  let parsed;
  try { parsed = JSON.parse(text); } catch (err) {
    throw new Error(`Cannot parse config ${filePath}: ${err.message}`);
  }
  return parsed;
}

/**
 * Merge a raw config with defaults and CLI overrides. The returned object is
 * plain data plus a few internal helpers; JSON.stringify ignores the helpers
 * only if they are non-enumerable — we keep the report metadata separate.
 */
export function normalizeConfig(raw = {}, overrides = {}) {
  const base = defaultConfig();
  const rawScope = raw.scope && typeof raw.scope === 'object' ? raw.scope : {};
  const rawMimic = raw.mimic && typeof raw.mimic === 'object' ? raw.mimic : {};
  const rawDream = raw.dream && typeof raw.dream === 'object' ? raw.dream : {};

  const cfg = {
    ...base,
    ...raw,
    target: overrides.target ?? raw.target ?? base.target,
    mode: overrides.mode ?? raw.mode ?? base.mode,
    scope: {
      allowHosts: mergeArray(mergeArray(ALLOWED_HOSTS_DEFAULT, rawScope.allowHosts), overrides.allowHosts),
      authorized: Boolean(overrides.authorized ?? rawScope.authorized ?? false),
    },
    publicRoutes: normalizeRouteList(raw.publicRoutes ?? base.publicRoutes),
    protectedRoutes: normalizeRouteList(raw.protectedRoutes ?? base.protectedRoutes),
    ignoreRoutes: normalizeRouteList(raw.ignoreRoutes ?? base.ignoreRoutes),
    routes: normalizeRouteList(raw.routes ?? base.routes),
    settleMs: Number(overrides.settleMs ?? raw.settleMs ?? base.settleMs),
    maxVariants: Number(overrides.maxVariants ?? raw.maxVariants ?? base.maxVariants),
    acts: Array.isArray(overrides.acts) ? overrides.acts : (Array.isArray(raw.acts) ? raw.acts : base.acts),
    mimic: {
      keys: Array.isArray(rawMimic.keys) ? rawMimic.keys.map(String) : [],
      values: Array.isArray(rawMimic.values) && rawMimic.values.length ? rawMimic.values.map(String) : [...DEFAULT_MIMIC_VALUES],
      states: Array.isArray(rawMimic.states) ? rawMimic.states : [],
    },
    dream: {
      authEndpoints: normalizeRouteList(rawDream.authEndpoints ?? base.dream.authEndpoints),
      faults: Array.isArray(rawDream.faults) && rawDream.faults.length ? rawDream.faults : base.dream.faults,
    },
    subdomains: Array.isArray(raw.subdomains) ? raw.subdomains : [],
    routeApis: {},
    apiEndpoints: [],
    notes: Array.isArray(raw.notes) ? raw.notes.map(String) : [],
  };

  const routeApis = raw.routeApis && typeof raw.routeApis === 'object' ? raw.routeApis : {};
  for (const [route, endpoints] of Object.entries(routeApis)) {
    cfg.routeApis[normalizePath(route)] = Array.isArray(endpoints) ? endpoints.map(String) : [String(endpoints)];
  }

  cfg.routeGuards = {};
  const rawRouteGuards = raw.routeGuards && typeof raw.routeGuards === 'object' ? raw.routeGuards : {};
  for (const [route, description] of Object.entries(rawRouteGuards)) {
    cfg.routeGuards[normalizePath(route)] = String(description);
  }

  const endpoints = Array.isArray(raw.apiEndpoints) ? raw.apiEndpoints : [];
  cfg.apiEndpoints = endpoints.map(normalizeEndpoint).filter(Boolean);

  // Every endpoint that a route references should also be known to the server
  // probe, even if the user did not repeat it in apiEndpoints.
  const known = new Set(cfg.apiEndpoints.map((e) => e.url));
  for (const endpointsOfRoute of Object.values(cfg.routeApis)) {
    for (const url of endpointsOfRoute) {
      if (!known.has(url)) {
        cfg.apiEndpoints.push({ url, method: 'GET', sensitive: [], expectedProtected: true });
        known.add(url);
      }
    }
  }

  cfg.acts = cfg.acts.filter((a) => ALL_ACTS.includes(a));
  if (!cfg.acts.length) cfg.acts = [...ALL_ACTS];

  const target = new URL(cfg.target || 'http://127.0.0.1:4173');
  if (!/^https?:$/.test(target.protocol)) throw new Error('Only http/https targets are supported.');
  if (target.pathname && target.pathname !== '/') {
    throw new Error('Target must be an origin (no base path), for example http://127.0.0.1:4173.');
  }
  cfg.target = target.origin;
  cfg._target = target;
  cfg._origin = target.origin;
  cfg._allowedHosts = new Set([...ALLOWED_HOSTS_DEFAULT, ...cfg.scope.allowHosts, ...cfg.subdomains].map((h) => String(h).toLowerCase()));
  return cfg;
}

export function assertScope(cfg) {
  const host = cfg._target.hostname.toLowerCase();
  if (isLocalHost(host)) return;
  if (!cfg.scope.authorized) {
    throw new Error(
      `Refusing non-local target ${cfg._target.host} without --authorized. ` +
      'Only audit systems you own or have written permission to test.'
    );
  }
  if (!cfg._allowedHosts.has(host)) {
    throw new Error(
      `Host ${host} is not in scope. Add it to scope.allowHosts (or subdomains) explicitly.`
    );
  }
}

export function endpointUrl(cfg, endpoint) {
  let url;
  try { url = new URL(endpoint, cfg._origin); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (!cfg._allowedHosts.has(host)) return null;
  if (!isLocalHost(host) && !cfg.scope.authorized) return null;
  return url;
}

export function targetUrl(cfg, routePath) {
  try { return new URL(routePath, cfg._origin).href; } catch { return null; }
}

export function describeScope(cfg) {
  return {
    target: cfg._origin,
    authorized: Boolean(cfg.scope.authorized),
    allowHosts: [...cfg._allowedHosts],
  };
}
