export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizePath(input) {
  if (!input) return '/';
  let value = String(input).trim();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = new URL(value).pathname;
  } catch {
    /* not a URL; treat as a path */
  }
  value = value.split(/[?#]/, 1)[0] || '/';
  if (!value.startsWith('/')) value = '/' + value;
  if (value.length > 1) value = value.replace(/\/+$/, '') || '/';
  return value;
}

export function normalizeRouteList(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(normalizePath))];
}

export function isLocalHost(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1' || hostname === '[::1]';
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

export function truncate(value, length = 160) {
  const text = String(value ?? '');
  return text.length > length ? text.slice(0, length - 1) + '…' : text;
}

export function maskValue(value, length = 70) {
  const text = String(value ?? '');
  if (text.length <= length) return text;
  return text.slice(0, length) + '…';
}

export function severityRank(severity) {
  return { critical: 4, high: 3, medium: 2, low: 1, info: 0 }[severity] ?? 0;
}

export function nowIso() {
  return new Date().toISOString();
}

export function formatDuration(ms) {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function parseArgv(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') { out._.push(...argv.slice(i + 1)); break; }
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    let key = arg.slice(2);
    let value;
    const eq = key.indexOf('=');
    if (eq >= 0) { value = key.slice(eq + 1); key = key.slice(0, eq); }
    if (key.startsWith('no-')) {
      out[key.slice(3)] = false;
      continue;
    }
    if (value === undefined) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { value = next; i++; } else value = true;
    }
    out[key] = value;
  }
  return out;
}

export function asList(value) {
  if (value === undefined || value === null || value === true || value === false) return [];
  if (Array.isArray(value)) return value;
  return String(value).split(',').map((v) => v.trim()).filter(Boolean);
}

export function pick(value, fallback) {
  return value === undefined || value === null ? fallback : value;
}

export function safeJson(value, fallback = null) {
  try { return JSON.parse(value); } catch { return fallback; }
}
