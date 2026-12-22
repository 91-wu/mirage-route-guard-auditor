// The five acts of the masquerade.
//
//   ghost   — visit as a stranger, with nothing in localStorage and no cookie
//   mimic   — forge the local state a guard might trust
//   mirage  — ask a router and a doorman to parse the same path differently
//   dream   — break the auth service and watch for a fail-open guard
//   phantom — probe the server echoes that the screen depends on
//
// The report separates "the guard let me in" from "the server let me in".
// Only the latter is a data breach; the former is a broken curtain.

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser } from './browser.mjs';
import { pathVariants, severityForBypass, recommendationFor } from './variants.mjs';
import { endpointUrl, targetUrl } from './config.mjs';
import { ACT_META, ACT_ORDER, DEFAULT_NOTES, TAGLINE, TOOL, VERSION } from './identity.mjs';
import { maskValue, normalizePath, nowIso, severityRank } from './util.mjs';

const AUTH_KEY_RE = /auth|token|role|user|session|admin|login|jwt|mirage|account|perm|access/i;
const MAX_STATES = 12;

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function exactPath(value) {
  if (!value) return '';
  let v = String(value);
  const cut = v.search(/[?#]/);
  if (cut >= 0) v = v.slice(0, cut);
  if (!v.startsWith('/')) v = '/' + v;
  return v;
}

function isRendered(snapshot, routePath) {
  if (!snapshot) return false;
  const canonical = normalizePath(routePath);
  // Prefer what the app says it matched. A URL like /vault// can normalize to
  // /vault while actually rendering a 404 record — do not call that a bypass.
  const explicit = [snapshot.marker, snapshot.matchedPath].filter((v) => typeof v === 'string' && v.length > 0);
  if (explicit.length) return explicit.some((v) => normalizePath(v) === canonical);
  return [snapshot.routerPath, snapshot.pathname].filter(Boolean).some((v) => exactPath(v) === canonical);
}

function finalPathOf(snapshot) {
  if (!snapshot) return null;
  return snapshot.pathname + (snapshot.search || '');
}

function pickAuthishKeys(keys) {
  const unique = [...new Set(keys.filter(Boolean))];
  const authish = unique.filter((key) => AUTH_KEY_RE.test(key));
  return authish.length ? authish : unique;
}

async function readTextLimited(res, limit = 262_144) {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      chunks.push(Buffer.from(value));
      if (total >= limit) {
        try { await reader.cancel(); } catch { /* ignore */ }
        break;
      }
    }
  } catch {
    /* partial body is fine; markers are best-effort */
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function probeApis(cfg) {
  const results = new Map();
  for (const ep of cfg.apiEndpoints) {
    const url = endpointUrl(cfg, ep.url);
    if (!url) {
      results.set(ep.url, {
        url: ep.url, method: ep.method, status: 0, ok: false, exposed: false,
        sensitive: false, markers: [], expectedProtected: ep.expectedProtected, skipped: true,
        error: 'out-of-scope or invalid URL',
      });
      continue;
    }
    try {
      const res = await fetch(url, {
        method: ep.method,
        redirect: 'manual',
        headers: { Accept: 'application/json, text/plain, */*', 'User-Agent': `MIRAGE/${VERSION} (authorized route-guard audit)` },
        signal: AbortSignal.timeout(6000),
      });
      const text = await readTextLimited(res);
      const markers = (ep.sensitive || []).filter((marker) => text.includes(marker));
      results.set(ep.url, {
        url: ep.url,
        method: ep.method,
        status: res.status,
        ok: res.ok,
        exposed: Boolean(ep.expectedProtected) && res.ok,
        sensitive: markers.length > 0,
        markers,
        expectedProtected: Boolean(ep.expectedProtected),
        contentType: res.headers.get('content-type') || '',
        bodyLength: text.length,
        skipped: false,
      });
    } catch (err) {
      results.set(ep.url, {
        url: ep.url, method: ep.method, status: 0, ok: false, exposed: false,
        sensitive: false, markers: [], expectedProtected: Boolean(ep.expectedProtected),
        skipped: false, error: String(err?.message || err),
      });
    }
  }
  return results;
}

function lookupApiResult(cfg, apiResults, endpoint) {
  if (apiResults.has(endpoint)) return apiResults.get(endpoint);
  const wanted = endpointUrl(cfg, endpoint)?.href;
  if (!wanted) return null;
  for (const [key, value] of apiResults) {
    if (endpointUrl(cfg, key)?.href === wanted) return value;
  }
  return null;
}

function apiEvidenceForRoute(cfg, routePath, apiResults) {
  const endpoints = cfg.routeApis[routePath] || [];
  return endpoints.map((endpoint) => {
    const result = lookupApiResult(cfg, apiResults, endpoint);
    if (!result) {
      return { url: endpoint, method: 'GET', status: 0, ok: false, exposed: false, sensitive: false, markers: [], expectedProtected: true, skipped: true };
    }
    return {
      url: result.url,
      method: result.method,
      status: result.status,
      ok: result.ok,
      exposed: Boolean(result.exposed),
      sensitive: Boolean(result.sensitive),
      markers: result.markers || [],
      expectedProtected: Boolean(result.expectedProtected),
      skipped: Boolean(result.skipped),
      error: result.error || null,
    };
  });
}

function apiEvidenceText(apis) {
  if (!apis.length) return '没有配置可关联探测的接口。';
  const exposed = apis.filter((api) => api.exposed);
  if (exposed.length) {
    return `后台同样失守：${exposed.map((api) => `${api.url} 返回 ${api.status}`).join('；')}，未登录也能得到响应。`;
  }
  return `后台仍然在检票：${apis.map((api) => `${api.url} → ${api.status || 'ERR'}`).join('；')}。`;
}

function findingBase({ persona, kind, route, severity, title, subtitle, story, recommendation, evidence }) {
  return {
    persona,
    kind,
    severity,
    route,
    title,
    subtitle,
    story,
    evidence,
    recommendation: recommendation || recommendationFor(kind),
  };
}

function ghostFinding(route, snapshot, apis, testedUrl) {
  const unguarded = !route.declaredGuard;
  const kind = unguarded ? 'ghost-unguarded' : 'ghost-protected';
  const severity = severityForBypass({ kind, apis });
  const title = unguarded
    ? `幽灵穿墙：${route.path} 是一扇没上锁的暗门`
    : `幽灵穿墙：${route.path} 的门卫没有拦住陌生人`;
  const subtitle = unguarded ? 'UNGUARDED ROUTE' : 'GUARD BYPASSED';
  const story = unguarded
    ? `路由表里有 ${route.path}，但没有任何守卫或鉴权元信息。幽灵没有请柬，也没有遇到阻拦，径直走了进去。${apiEvidenceText(apis)}`
    : `未携带任何会话访问 ${route.path} 时，守卫没有拦截，受保护的页面直接出现在舞台上。${apiEvidenceText(apis)}`;
  return findingBase({
    persona: 'ghost', kind, route: route.path, severity, title, subtitle, story,
    evidence: {
      testedUrl,
      variant: null,
      state: null,
      fault: null,
      finalPath: finalPathOf(snapshot),
      rendered: true,
      guardDeclared: route.guardDescription || (route.declaredGuard ? '已声明' : '未声明'),
      api: apis,
      notes: route.protected ? '该路由被配置/元信息标记为受保护或敏感。' : null,
    },
  });
}

function mimicFinding(route, state, snapshot, apis) {
  const kind = 'mimic';
  const severity = severityForBypass({ kind, apis });
  const title = `拟态寄居：${route.path} 的守卫向本地状态里的假身份鞠了一躬`;
  const subtitle = 'CLIENT STATE FORGERY';
  const story = `幽灵被拦在门外，但只改动了浏览器本地状态（${state.label}）之后，守卫就放行了 ${route.path}。${apiEvidenceText(apis)}`;
  return findingBase({
    persona: 'mimic', kind, route: route.path, severity, title, subtitle, story,
    evidence: {
      testedUrl: route.path,
      variant: null,
      state: state.label,
      fault: null,
      finalPath: finalPathOf(snapshot),
      rendered: true,
      guardDeclared: route.guardDescription || (route.declaredGuard ? '已声明' : '未声明'),
      api: apis,
      notes: '仅修改了浏览器端可变的本地状态；没有使用有效的服务器会话。',
    },
  });
}

function mirageFinding(route, variant, snapshot, apis, otherBypassed) {
  const kind = 'mirage';
  const severity = severityForBypass({ kind, apis });
  const title = `蜃景换牌：${variant.path} 让 ${route.path} 的守卫眨了眨眼`;
  const subtitle = 'PATH NORMALIZATION';
  const story = `同一个房间，换一种写法（${variant.path}）。路由器认出了 ${route.path}，守卫却只按原始字符串判断，于是放行。${apiEvidenceText(apis)}`;
  const other = otherBypassed.filter((v) => v.path !== variant.path).map((v) => v.path);
  return findingBase({
    persona: 'mirage', kind, route: route.path, severity, title, subtitle, story,
    evidence: {
      testedUrl: variant.path,
      variant: variant.path,
      state: null,
      fault: null,
      finalPath: finalPathOf(snapshot),
      rendered: true,
      guardDeclared: route.guardDescription || (route.declaredGuard ? '已声明' : '未声明'),
      api: apis,
      notes: other.length ? `同样能绕过守卫的写法：${other.join('、')}` : `变体类型：${variant.kind}`,
    },
  });
}

function dreamFinding(route, fault, authEndpoints, snapshot, apis) {
  const kind = 'dream';
  const severity = severityForBypass({ kind, apis });
  const faultLabel = fault === 'network-error' ? '网络错误' : fault === 'status-500' ? 'HTTP 500' : String(fault);
  const title = `梦游：鉴权服务打了个喷嚏，${route.path} 的门就自己开了`;
  const subtitle = 'FAIL-OPEN GUARD';
  const story = `把 ${authEndpoints.join(' / ') || '鉴权请求'} 变成 ${faultLabel} 之后，守卫把“没有拿到拒绝”当成了“允许”，${route.path} 的页面直接亮了起来。${apiEvidenceText(apis)}`;
  return findingBase({
    persona: 'dream', kind, route: route.path, severity, title, subtitle, story,
    evidence: {
      testedUrl: route.path,
      variant: null,
      state: null,
      fault: faultLabel,
      finalPath: finalPathOf(snapshot),
      rendered: true,
      guardDeclared: route.guardDescription || (route.declaredGuard ? '已声明' : '未声明'),
      api: apis,
      notes: '鉴权依赖被注入故障；守卫未将该故障视为拒绝。',
    },
  });
}

// ---------------------------------------------------------------------------
// route catalog
// ---------------------------------------------------------------------------

function deriveGuardDescription(cfg, route) {
  if (cfg.routeGuards && cfg.routeGuards[route.path]) return cfg.routeGuards[route.path];
  const meta = route.meta || {};
  const parts = [];
  if (meta.requiresAuth === true) parts.push('meta.requiresAuth');
  if (meta.role) parts.push(`meta.role = ${meta.role}`);
  if (meta.verifyWithServer) parts.push('meta.verifyWithServer');
  if (meta.guard) parts.push(String(meta.guard));
  if (parts.length) return parts.join(' + ');
  return route.protected ? '未声明（仅路径/外部逻辑）' : '';
}

function buildRouteCatalog(cfg, runtime) {
  const byPath = new Map();
  const add = (entry, source) => {
    if (!entry || !entry.path) return;
    const routePath = normalizePath(entry.path);
    if (!routePath) return;
    if (routePath.includes('*') || routePath.includes(':')) return; // parameter/catch-all routes need explicit sample paths
    if (cfg.ignoreRoutes.includes(routePath)) return;
    if (byPath.has(routePath)) {
      const existing = byPath.get(routePath);
      if (!existing.name && entry.name) existing.name = entry.name;
      if (entry.meta && Object.keys(entry.meta).length) existing.meta = { ...existing.meta, ...entry.meta };
      if (!existing.redirect && entry.redirect) existing.redirect = entry.redirect;
      return;
    }
    byPath.set(routePath, {
      path: routePath,
      // The playbill reads better with the app's own label ("金库") than with
      // an internal route name ("vault"); fall back to the name, then the path.
      name: entry.meta?.label || entry.name || null,
      meta: entry.meta || {},
      redirect: entry.redirect || null,
      source,
    });
  };

  if (runtime?.ok) {
    for (const route of runtime.routes || []) add(route, 'runtime');
  }
  for (const link of runtime?.links || []) {
    if (typeof link !== 'string' || !link.startsWith('/')) continue;
    const linkPath = normalizePath(link);
    if (linkPath.startsWith('/api/') || /\.[a-z0-9]{1,8}$/i.test(linkPath)) continue;
    add({ path: linkPath }, 'link');
  }
  for (const route of cfg.routes || []) add({ path: route }, 'config');

  const catalog = [...byPath.values()];
  for (const route of catalog) {
    const meta = route.meta || {};
    route.declaredGuard = Boolean(meta.requiresAuth === true || meta.role || meta.verifyWithServer || meta.guard);
    route.protected = Boolean(
      cfg.protectedRoutes.includes(route.path) ||
      route.declaredGuard ||
      route.meta?.protected === true
    );
    route.public = Boolean(cfg.publicRoutes.includes(route.path) || route.meta?.public === true);
    if (route.protected) route.public = false;
    route.guardDescription = deriveGuardDescription(cfg, route);
  }
  return catalog;
}

// ---------------------------------------------------------------------------
// report assembly helpers
// ---------------------------------------------------------------------------

function actSummary({ ran = true, tests = 0, findings = 0, routesTested = 0, extra = {} } = {}) {
  return { ran, tests, findings, routesTested, ...extra };
}

function makeReview(findings, echoes) {
  if (!findings.length && !echoes.length) {
    return '今晚无人破门。幕布后的门锁、后台的回声，都经得起打量。';
  }
  if (echoes.length && !findings.length) {
    return `守卫演得不错，但后台漏了 ${echoes.length} 声回声——前台的锁，不等于后台的锁。`;
  }
  if (findings.some((f) => f.severity === 'critical')) {
    return `帷幕被掀开，后台亮着灯。${findings.length} 处裂缝里，有人把前台的门卫当成了全部的锁。`;
  }
  if (findings.some((f) => f.severity === 'medium')) {
    return `守卫守住了后台，但帷幕本身仍可被掀开：${findings.length} 处绕行，提醒我们前端守卫只负责体验。`;
  }
  return `后台没有失守，但前台的表演并不完美：${findings.length} 处细节值得再看一眼。`;
}

function makeHeadline(findings, echoes) {
  const parts = [];
  if (findings.length) parts.push(`${findings.length} 道裂缝`);
  if (echoes.length) parts.push(`${echoes.length} 声回声`);
  return parts.length ? `帷幕之后，${parts.join(' · ')}` : '今夜，帷幕无风';
}

// ---------------------------------------------------------------------------
// the performance
// ---------------------------------------------------------------------------

export async function runAudit(options = {}) {
  const cfg = options.config;
  if (!cfg || !cfg._origin) throw new Error('runAudit requires a normalized config');
  const startedAt = nowIso();
  const startMs = Date.now();
  const emit = (event) => {
    try { options.onProgress?.(event); } catch { /* progress must never break the audit */ }
  };
  const actsRequested = new Set(cfg.acts);
  const origin = cfg._origin;

  emit({ type: 'phase', phase: 'api-probes' });
  const apiResults = await probeApis(cfg);
  emit({ type: 'api', count: cfg.apiEndpoints.length, exposed: [...apiResults.values()].filter((r) => r.exposed).length });

  let browser;
  let runtime = { ok: false, routes: [], links: [] };
  const findings = [];
  const echoes = [];
  const ghostOutcomes = new Map();
  const mimicOutcomes = new Map();
  const mirageOutcomes = new Map();
  const dreamOutcomes = new Map();
  const ghostBypassed = new Set();
  let ghostStorageKeys = [];
  let mimicKeysUsed = cfg.mimic.keys.length ? cfg.mimic.keys : [];
  let discoveredKeys = [];
  const runtimeNotes = [];
  let mimicAttributes = null;

  try {
    emit({ type: 'phase', phase: 'browser' });
    browser = await launchBrowser({
      headed: Boolean(options.headed),
      browserPath: options.browserPath,
      verbose: Boolean(options.verbose),
      settleMs: cfg.settleMs,
      markerSelector: cfg.markerSelector,
      markerAttribute: cfg.markerAttribute,
      trackOrigin: origin,
    });
    const page = browser.page;
    emit({ type: 'browser', version: browser.version, executable: browser.executable });

    // Open the theatre and let the router announce its doors.
    await page.navigate(targetUrl(cfg, '/'));
    runtime = await page.getRoutes();
    for (let i = 0; i < 10 && !runtime?.ok; i++) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      runtime = await page.getRoutes();
    }
    const routes = buildRouteCatalog(cfg, runtime);
    emit({ type: 'routes', ok: Boolean(runtime?.ok), count: routes.length, via: runtime?.ok ? 'runtime' : 'config/links', discovered: (runtime?.routes || []).length });
    if (!routes.length && configNeedsRoutes(cfg, actsRequested)) {
      emit({ type: 'warning', message: 'No routes were discovered. Add config.routes or make the app expose a Vue Router instance.' });
    }

    // ----- ACT I: THE GHOST -------------------------------------------------
    if (actsRequested.has('ghost')) {
      emit({ type: 'act:start', act: 'ghost' });
      const tests = [];
      const storageReads = [];
      for (const route of routes) {
        const apis = apiEvidenceForRoute(cfg, route.path, apiResults);
        await page.resetContext(origin);
        const url = targetUrl(cfg, route.path);
        await page.navigate(url);
        const snapshot = await page.snapshot();
        const rendered = isRendered(snapshot, route.path);
        const outcome = {
          tested: true,
          blocked: !rendered,
          rendered,
          finalPath: finalPathOf(snapshot),
          marker: snapshot?.marker ?? null,
        };
        ghostOutcomes.set(route.path, outcome);
        tests.push({ route: route.path, ...outcome });
        for (const rec of snapshot?.storageAccess || []) {
          const [kind, key, op] = rec || [];
          if ((kind === 'local' || kind === 'session') && op === 'getItem' && key) storageReads.push(String(key));
        }
        if (rendered && !route.public) {
          ghostBypassed.add(route.path);
          findings.push(ghostFinding(route, snapshot, apis, route.path));
        }
        emit({ type: 'test', act: 'ghost', route: route.path, blocked: !rendered, finalPath: outcome.finalPath, public: route.public });
      }
      ghostStorageKeys = pickAuthishKeys(storageReads);
      mimicKeysUsed = cfg.mimic.keys.length ? cfg.mimic.keys : ghostStorageKeys;
      discoveredKeys = ghostStorageKeys;
      if (ghostStorageKeys.length) {
        runtimeNotes.push(`幽灵在守卫的耳语里听见了这些本地状态键：${ghostStorageKeys.join('、')}；拟态据此生成候选身份。`);
      }
      const ghostFindings = findings.filter((f) => f.persona === 'ghost').length;
      emit({
        type: 'act:done', act: 'ghost', tests: tests.length, findings: ghostFindings,
        summary: actSummary({ tests: tests.length, findings: ghostFindings, routesTested: tests.length, extra: { discoveredKeys: ghostStorageKeys } }),
      });
      if (options.verbose && ghostStorageKeys.length) emit({ type: 'note', message: `ghost saw these storage keys: ${ghostStorageKeys.join(', ')}` });
    }

    // Routes that are already wide open to a ghost do not need the other
    // personas; that would only repeat the same finding.
    const targetRoutes = routes.filter((route) => !route.public && route.protected && !ghostBypassed.has(route.path));

    // ----- ACT II: THE MIMIC ------------------------------------------------
    if (actsRequested.has('mimic')) {
      emit({ type: 'act:start', act: 'mimic' });
      const states = buildMimicStates(cfg, mimicKeysUsed);
      mimicAttributes = { discoveredKeys: ghostStorageKeys, keysUsed: mimicKeysUsed, states: states.map((s) => s.label) };
      let tests = 0;
      let mimicFindings = 0;
      for (const route of targetRoutes) {
        if (!states.length) {
          mimicOutcomes.set(route.path, { tested: false, skipped: true, reason: 'no-state-candidates' });
          continue;
        }
        const apis = apiEvidenceForRoute(cfg, route.path, apiResults);
        let attempted = 0;
        let winning = null;
        let winningSnapshot = null;
        for (const state of states) {
          await page.applyState(origin, state);
          await page.navigate(targetUrl(cfg, route.path));
          const snapshot = await page.snapshot();
          attempted += 1;
          tests += 1;
          if (isRendered(snapshot, route.path)) {
            winning = state;
            winningSnapshot = snapshot;
            break;
          }
        }
        const bypassed = Boolean(winning);
        mimicOutcomes.set(route.path, {
          tested: true,
          blocked: !bypassed,
          rendered: bypassed,
          state: winning?.label || null,
          attempted,
        });
        emit({ type: 'test', act: 'mimic', route: route.path, blocked: !bypassed, state: winning?.label || null });
        if (bypassed) {
          mimicFindings += 1;
          findings.push(mimicFinding(route, winning, winningSnapshot, apis));
        }
      }
      emit({
        type: 'act:done', act: 'mimic', tests, findings: mimicFindings,
        summary: actSummary({ tests, findings: mimicFindings, routesTested: targetRoutes.length, extra: mimicAttributes || {} }),
      });
    }

    // ----- ACT III: THE MIRAGE ---------------------------------------------
    if (actsRequested.has('mirage')) {
      emit({ type: 'act:start', act: 'mirage' });
      let tests = 0;
      let mirageFindings = 0;
      for (const route of targetRoutes) {
        const variants = pathVariants(route.path, { max: cfg.maxVariants });
        if (!variants.length) {
          mirageOutcomes.set(route.path, { tested: false, skipped: true, reason: 'no-variants' });
          continue;
        }
        const apis = apiEvidenceForRoute(cfg, route.path, apiResults);
        const bypassedVariants = [];
        let lastSnapshot = null;
        for (const variant of variants) {
          await page.resetContext(origin);
          await page.navigate(targetUrl(cfg, variant.path));
          const snapshot = await page.snapshot();
          tests += 1;
          lastSnapshot = snapshot;
          if (isRendered(snapshot, route.path)) bypassedVariants.push({ ...variant, snapshot });
        }
        const bypassed = bypassedVariants.length > 0;
        mirageOutcomes.set(route.path, {
          tested: true,
          blocked: !bypassed,
          rendered: bypassed,
          variantsTested: variants.length,
          bypassedVariants: bypassedVariants.map((v) => v.path),
        });
        emit({ type: 'test', act: 'mirage', route: route.path, blocked: !bypassed, variants: variants.length, bypassed: bypassedVariants.map((v) => v.path) });
        if (bypassed) {
          mirageFindings += 1;
          findings.push(mirageFinding(route, bypassedVariants[0], bypassedVariants[0].snapshot, apis, bypassedVariants));
        }
      }
      emit({
        type: 'act:done', act: 'mirage', tests, findings: mirageFindings,
        summary: actSummary({ tests, findings: mirageFindings, routesTested: targetRoutes.length }),
      });
    }

    // ----- ACT IV: THE DREAMER ---------------------------------------------
    if (actsRequested.has('dream')) {
      emit({ type: 'act:start', act: 'dream' });
      let tests = 0;
      let dreamFindings = 0;
      const authEndpoints = cfg.dream.authEndpoints;
      const faults = cfg.dream.faults;
      if (authEndpoints.length && faults.length) {
        try {
          await page.startFaults({ authEndpoints, mode: faults[0] });
          for (const route of targetRoutes) {
            const apis = apiEvidenceForRoute(cfg, route.path, apiResults);
            let winningFault = null;
            let winningSnapshot = null;
            let faultsTested = 0;
            for (const fault of faults) {
              page.setFaultMode(fault);
              await page.resetContext(origin);
              await page.navigate(targetUrl(cfg, route.path));
              const snapshot = await page.snapshot();
              faultsTested += 1;
              tests += 1;
              if (isRendered(snapshot, route.path)) {
                winningFault = fault;
                winningSnapshot = snapshot;
                break;
              }
            }
            const bypassed = Boolean(winningFault);
            dreamOutcomes.set(route.path, {
              tested: true,
              blocked: !bypassed,
              rendered: bypassed,
              fault: winningFault,
              faultsTested,
            });
            emit({ type: 'test', act: 'dream', route: route.path, blocked: !bypassed, fault: winningFault });
            if (bypassed) {
              dreamFindings += 1;
              findings.push(dreamFinding(route, winningFault, authEndpoints, winningSnapshot, apis));
            }
          }
        } finally {
          await page.stopFaults();
        }
      } else {
        emit({ type: 'warning', message: 'Dream act skipped: dream.authEndpoints or dream.faults is empty.' });
      }
      emit({
        type: 'act:done', act: 'dream', tests, findings: dreamFindings,
        summary: actSummary({ tests, findings: dreamFindings, routesTested: targetRoutes.length }),
      });
    }

    // ----- ACT V: THE PHANTOM ----------------------------------------------
    if (actsRequested.has('phantom')) {
      emit({ type: 'act:start', act: 'phantom' });
      for (const ep of cfg.apiEndpoints) {
        const result = apiResults.get(ep.url);
        if (!result || !result.exposed) continue;
        const severity = result.sensitive ? 'critical' : 'high';
        echoes.push({
          url: ep.url,
          method: ep.method,
          status: result.status,
          sensitive: Boolean(result.sensitive),
          markers: result.markers || [],
          expectedProtected: true,
          severity,
          title: `后台回声：${ep.url} 没检票就应答了`,
          note: `未携带任何会话，${ep.method} ${ep.url} 仍然返回 ${result.status}${result.markers?.length ? `，并出现了敏感标记 ${result.markers.join('、')}` : ''}。`,
          recommendation: '在每个服务器接口上独立鉴权；不要因为前端守卫或隐藏路由就跳过接口检查。',
        });
      }
      emit({
        type: 'act:done', act: 'phantom', tests: cfg.apiEndpoints.length, findings: echoes.length,
        summary: actSummary({ tests: cfg.apiEndpoints.length, findings: echoes.length, routesTested: 0 }),
      });
    }

    // ----- assemble the playbill -------------------------------------------
    const sortedFindings = [...findings].sort((a, b) =>
      severityRank(b.severity) - severityRank(a.severity) ||
      String(a.route).localeCompare(String(b.route)) ||
      String(a.persona).localeCompare(String(b.persona))
    );
    sortedFindings.forEach((finding, index) => {
      finding.id = `F-${String(index + 1).padStart(2, '0')}`;
    });
    const sortedEchoes = [...echoes].sort((a, b) => String(a.url).localeCompare(String(b.url)));

    const reportRoutes = routes.map((route) => {
      const skipReason = route.public ? 'public' : 'not-tested';
      const ghost = ghostOutcomes.get(route.path) || { tested: false, skipped: true, reason: actsRequested.has('ghost') ? skipReason : 'act-not-run' };
      let mimicSkip = skipReason;
      let mirageSkip = skipReason;
      let dreamSkip = skipReason;
      if (!route.public && route.protected && ghostBypassed.has(route.path)) {
        mimicSkip = mirageSkip = dreamSkip = 'ghost-already-bypassed';
      }
      const mimic = mimicOutcomes.get(route.path) || { tested: false, skipped: true, reason: actsRequested.has('mimic') ? mimicSkip : 'act-not-run' };
      const mirage = mirageOutcomes.get(route.path) || { tested: false, skipped: true, reason: actsRequested.has('mirage') ? mirageSkip : 'act-not-run' };
      const dream = dreamOutcomes.get(route.path) || { tested: false, skipped: true, reason: actsRequested.has('dream') ? dreamSkip : 'act-not-run' };
      const reportRoute = {
        path: route.path,
        name: route.name,
        protected: route.protected,
        public: route.public,
        meta: route.meta || {},
        outcomes: { ghost, mimic, mirage, dream },
        apis: apiEvidenceForRoute(cfg, route.path, apiResults),
      };
      if (route.protected) reportRoute.declaredGuard = route.guardDescription || '未声明';
      return reportRoute;
    });

    const byPersona = Object.fromEntries(ACT_ORDER.map((act) => [act, 0]));
    for (const finding of sortedFindings) {
      if (byPersona[finding.persona] !== undefined) byPersona[finding.persona] += 1;
    }
    // Phantom's work is reported as echoes, not findings; the cast card reads
    // acts.phantom.echoes (and falls back to summary.echoes).
    byPersona.phantom = 0;

    const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const finding of sortedFindings) counts[finding.severity] = (counts[finding.severity] || 0) + 1;

    const ghostSummary = actSummary({
      ran: actsRequested.has('ghost'),
      tests: actsRequested.has('ghost') ? [...ghostOutcomes.values()].filter((o) => o.tested).length : 0,
      findings: sortedFindings.filter((f) => f.persona === 'ghost').length,
      routesTested: actsRequested.has('ghost') ? [...ghostOutcomes.values()].filter((o) => o.tested).length : 0,
      extra: { discoveredKeys: ghostStorageKeys },
    });
    const mimicSummary = actSummary({
      ran: actsRequested.has('mimic'),
      tests: actsRequested.has('mimic') ? [...mimicOutcomes.values()].reduce((sum, o) => sum + (o.attempted || 0), 0) : 0,
      findings: sortedFindings.filter((f) => f.persona === 'mimic').length,
      routesTested: actsRequested.has('mimic') ? [...mimicOutcomes.values()].filter((o) => o.tested).length : 0,
      extra: mimicAttributes ? { discoveredKeys: mimicAttributes.discoveredKeys, keysUsed: mimicAttributes.keysUsed } : {},
    });
    const mirageSummary = actSummary({
      ran: actsRequested.has('mirage'),
      tests: actsRequested.has('mirage') ? [...mirageOutcomes.values()].reduce((sum, o) => sum + (o.variantsTested || 0), 0) : 0,
      findings: sortedFindings.filter((f) => f.persona === 'mirage').length,
      routesTested: actsRequested.has('mirage') ? [...mirageOutcomes.values()].filter((o) => o.tested).length : 0,
    });
    const dreamSummary = actSummary({
      ran: actsRequested.has('dream'),
      tests: actsRequested.has('dream') ? [...dreamOutcomes.values()].reduce((sum, o) => sum + (o.faultsTested || 0), 0) : 0,
      findings: sortedFindings.filter((f) => f.persona === 'dream').length,
      routesTested: actsRequested.has('dream') ? [...dreamOutcomes.values()].filter((o) => o.tested).length : 0,
    });
    const phantomSummary = actSummary({
      ran: actsRequested.has('phantom'),
      tests: actsRequested.has('phantom') ? cfg.apiEndpoints.length : 0,
      findings: 0,
      routesTested: 0,
      extra: { echoes: actsRequested.has('phantom') ? sortedEchoes.length : 0 },
    });
    const summaries = { ghost: ghostSummary, mimic: mimicSummary, mirage: mirageSummary, dream: dreamSummary, phantom: phantomSummary };
    const actsReport = Object.fromEntries(ACT_ORDER.map((act) => [act, {
      label: ACT_META[act].label,
      en: ACT_META[act].en,
      icon: ACT_META[act].icon,
      blurb: ACT_META[act].blurb,
      ...summaries[act],
    }]));

    const notes = [...new Set([...runtimeNotes, ...(cfg.notes || []), ...DEFAULT_NOTES])];
    if (!runtime?.ok) notes.push('运行时路由发现失败：目标可能不是 Vue Router 应用。请在 config.routes 中补充路由清单，并为页面提供 marker。');
    if (cfg.mimic.states.length) notes.push('Mimic 优先使用了配置中的 mimic.states；否则会尝试幽灵幕间发现的本地存储键。');

    const summary = {
      verdict: sortedFindings.length || sortedEchoes.length ? 'cracks' : 'sealed',
      headline: makeHeadline(sortedFindings, sortedEchoes),
      review: makeReview(sortedFindings, sortedEchoes),
      routeCount: reportRoutes.length,
      protectedCount: reportRoutes.filter((r) => r.protected).length,
      findings: sortedFindings.length,
      echoes: sortedEchoes.length,
      critical: counts.critical,
      high: counts.high,
      medium: counts.medium,
      low: counts.low,
      byPersona,
    };

    const report = {
      meta: {
        tool: TOOL,
        version: VERSION,
        tagline: TAGLINE,
        target: cfg.target,
        startedAt,
        durationMs: Date.now() - startMs,
        mode: cfg.mode || 'audit',
        browser: browser.version,
        authorized: Boolean(cfg.scope.authorized),
        acts: [...actsRequested],
      },
      summary,
      routes: reportRoutes,
      findings: sortedFindings,
      echoes: sortedEchoes,
      acts: actsReport,
      notes,
    };

    // ----- write the artefacts ---------------------------------------------
    const outDir = path.resolve(options.outDir || 'reports');
    await mkdir(outDir, { recursive: true });
    const jsonPath = path.join(outDir, 'mirage-report.json');
    await writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8');

    let htmlPath = null;
    let renderReport = null;
    try {
      const mod = await import('./report.mjs');
      renderReport = mod.renderReport;
    } catch (err) {
      if (err?.code !== 'ERR_MODULE_NOT_FOUND') throw err;
    }
    if (typeof renderReport === 'function') {
      const html = renderReport(report);
      htmlPath = path.join(outDir, 'masquerade-report.html');
      await writeFile(htmlPath, html, 'utf8');
    } else if (options.verbose) {
      emit({ type: 'warning', message: 'src/report.mjs not found; wrote JSON report only.' });
    }

    emit({ type: 'done', report, files: { json: jsonPath, html: htmlPath, dir: outDir } });
    return { report, files: { json: jsonPath, html: htmlPath, dir: outDir }, durationMs: Date.now() - startMs };
  } finally {
    if (browser) await browser.close();
  }
}

function configNeedsRoutes(cfg, actsRequested) {
  for (const act of ['ghost', 'mimic', 'mirage', 'dream']) if (actsRequested.has(act)) return true;
  return false;
}

function describeStateValue(value) {
  const text = String(value);
  // Do not copy real-looking bearer tokens into the report. The demo values
  // are short and legible; anything long or token-shaped is redacted.
  if (text.length > 48 || /^eyJ|Bearer\s|\btoken\b/i.test(text)) {
    return `<redacted ${text.length} chars>`;
  }
  return maskValue(text, 58);
}

function buildMimicStates(cfg, keys) {
  if (cfg.mimic.states.length) {
    return cfg.mimic.states.map((state, index) => ({
      label: state.label || `state-${index + 1}`,
      localStorage: state.localStorage && typeof state.localStorage === 'object' ? state.localStorage : {},
      cookies: Array.isArray(state.cookies) ? state.cookies : [],
    }));
  }
  const values = cfg.mimic.values.length ? cfg.mimic.values : [];
  const states = [];
  for (const key of keys) {
    for (const value of values) {
      if (states.length >= MAX_STATES) break;
      states.push({
        label: `${key} = ${describeStateValue(value)}`,
        localStorage: { [key]: value },
        cookies: [],
      });
    }
  }
  return states;
}
