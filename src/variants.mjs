// Paths are just strings until a router and a server disagree about them.
// This is the Mirage persona's prop bag: variants that keep a route's meaning
// in one parser but break an overly-literal guard in another.

import { normalizePath } from './util.mjs';

function encodeFirstChar(segment) {
  if (!segment) return segment;
  const code = segment.charCodeAt(0);
  if (code > 127 || !/[A-Za-z0-9_.~-]/.test(segment[0])) return segment;
  return '%' + code.toString(16).padStart(2, '0') + segment.slice(1);
}

export function pathVariants(routePath, { max = 8 } = {}) {
  const clean = normalizePath(routePath);
  if (clean === '/' || max <= 0) return [];
  const segments = clean.split('/').filter(Boolean);
  if (!segments.length) return [];
  const first = segments[0];
  const rest = segments.slice(1);
  const add = (list, v, kind) => {
    if (!v || v === clean) return;
    if (!v.startsWith('/') || v.startsWith('//')) return;
    if (list.some((x) => x.path === v)) return;
    list.push({ path: v, kind });
  };
  const variants = [];

  // 1. A trailing slash. Routers often treat it as the same room; hand-written
  // path-prefix guards sometimes do not.
  add(variants, clean.endsWith('/') ? clean.slice(0, -1) : clean + '/', 'trailing-slash');

  // 2. Case variants. Vue Router's matcher is case-insensitive by default.
  const capitalised = first.charAt(0).toUpperCase() + first.slice(1);
  add(variants, '/' + [capitalised, ...rest].join('/'), 'case');
  add(variants, '/' + [first.toUpperCase(), ...rest.map((s) => s.toUpperCase())].join('/'), 'case-all');

  // 3. Percent-encoded first character. Two parsers can disagree about whether
  // to decode before matching or after.
  add(variants, '/' + [encodeFirstChar(first), ...rest].join('/'), 'encoding');

  // 4. A dot segment (resolved by the browser, not necessarily by the guard).
  add(variants, clean + '/.', 'dot-segment');

  // 5. A matrix-style suffix (some route matchers ignore it; string checks do not).
  add(variants, clean + ';mirage=1', 'matrix-param');

  // 6. Query string. to.path usually drops it, to.fullPath does not.
  add(variants, clean + '?mirage=1', 'query');

  // 7. A doubled slash. Normative URL parsers collapse it; regex matchers might not.
  add(variants, clean + '//', 'double-slash');

  // 8. A trailing tab/newline-ish suffix (encoded) can be stripped by some URL
  // parsers and kept by others.
  add(variants, clean + '%09', 'trailing-encoded-tab');

  return variants.slice(0, max);
}

/**
 * Severity policy: what actually fell through the curtain?
 * critical — an associated API answered without a session / returned a marker.
 * high     — a protected screen was reachable, or an unguarded route exists.
 * medium   — a client-side guard was bypassed but the server held the line.
 * low      — informational.
 */
export function severityForBypass({ kind, apis = [] }) {
  const exposed = apis.some((a) => a && a.exposed);
  if (exposed) return 'critical';
  if (kind === 'ghost-unguarded') return 'high';
  if (kind === 'ghost-protected') return 'high';
  if (kind === 'mirage') return 'medium';
  if (kind === 'dream') return 'medium';
  if (kind === 'mimic') return 'medium';
  return 'low';
}

/** The human/voice recommendation for a finding kind. */
export function recommendationFor(kind, mode) {
  const shared = '在前端，守卫只负责体验；真正的门锁必须在每个服务器接口上。';
  switch (kind) {
    case 'ghost-unguarded':
      return `给这条路由补上明确的守卫与服务器鉴权，并把路由表改成默认拒绝；不要让它只存在于 bundle 里。 ${shared}`;
    case 'ghost-protected':
      return `检查守卫为什么没有拦截未登录访问，并确认关联接口在服务器端独立鉴权。 ${shared}`;
    case 'mimic':
      return `不要用 localStorage/sessionStorage 中的角色或登录标志做权限判断；守卫应询问服务器会话，接口应按服务器身份授权。 ${shared}`;
    case 'mirage':
      return `按路由记录（meta/record）而不是原始 URL 字符串做权限判定；统一客户端与服务器的大小写、尾斜杠和编码规范化。 ${shared}`;
    case 'dream':
      return `鉴权请求失败（超时、5xx、断网）时必须 fail-closed；不要把“没拿到拒绝”当作“允许”。 ${shared}`;
    default:
      return shared;
  }
}
