import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderReport } from '../src/report.mjs';

const sample = JSON.parse(readFileSync(new URL('../docs/report-sample.json', import.meta.url), 'utf8'));

function countMatches(html, pattern) {
  return (html.match(pattern) || []).length;
}

test('sample report renders all acts in order with the expected evidence', () => {
  const html = renderReport(sample);

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.ok(html.includes('<meta charset="utf-8">'));
  assert.ok(html.includes('name="viewport" content="width=device-width, initial-scale=1'));
  assert.ok(html.includes('<title>MIRAGE · 蜃楼 — 路由守卫的假面舞会</title>'));
  assert.ok(html.includes('A MASQUERADE OF ROUTE GUARDS'));
  assert.ok(html.includes('路由守卫只是一层帷幕。'));
  assert.ok(html.includes('https://stage.example.test'));
  assert.ok(html.includes('THE VERDICT'));
  assert.ok(html.includes('CRACKS'));
  assert.ok(html.includes('重演帷幕'));

  const order = [
    'id="top"',
    'id="cast"',
    'id="performance"',
    'id="findings"',
    'id="echoes"',
    'id="critic"',
    'class="footer"'
  ];
  let cursor = -1;
  for (const marker of order) {
    const position = html.indexOf(marker);
    assert.ok(position > cursor, `expected ${marker} after the previous act`);
    cursor = position;
  }

  // The sample is a cracks verdict: 4 protected routes, 5 findings, 2 echoes.
  assert.equal(countMatches(html, /<article class="route-card/g), 4);
  assert.equal(countMatches(html, /<article class="finding-card/g), 5);
  assert.equal(countMatches(html, /<article class="echo-card/g), 2);
  assert.equal(countMatches(html, /<span class="tag tag--protected">受保护<\/span>/g), 4);

  assert.ok(html.includes('请柬上写着 owner，门就开了'));
  assert.ok(html.includes('守卫回头时，账单已经唱完'));
  assert.ok(html.includes('门牌换了大小写，守卫就认不出了'));
  assert.ok(html.includes('散场之后，页面还在梦里'));
  assert.ok(html.includes('散场后，导出接口还在营业'));
  assert.ok(html.includes('成员名单在后台点名'));
  assert.ok(html.includes('GET /api/admin/export?scope=all'));
  assert.ok(html.includes('后台才是真正的锁'));
  assert.ok(html.includes('The curtain never closes.'));
  assert.ok(html.includes('授权测试告知'));
  assert.ok(html.includes('今晚无人破门') === false);
  assert.ok(html.includes('后台没有回声') === false);

  // Outcome semantics: guard held vs. a protected route that still rendered.
  assert.ok(html.includes('守住'));
  assert.ok(html.includes('破幕'));
  assert.ok(html.includes('拦截 是 · 渲染 是'));

  // Filters (hidden until the inline script runs) and their no-JS fallback.
  assert.ok(html.includes('id="finding-filters" hidden'));
  assert.ok(html.includes('data-filter-kind="all"'));
  assert.ok(html.includes('data-filter-kind="severity"'));
  assert.ok(html.includes('data-filter-kind="persona"'));
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(html.includes('<noscript><p class="nojs-note">'));
});

test('hostile data is escaped in text, code, and attribute contexts', () => {
  const hostile = '"><script>alert("xss")</script><img src=x onerror="alert(1)"><style></style>';
  const report = structuredClone(sample);

  report.meta.tool = hostile;
  report.meta.target = 'https://evil.example/"><script>alert("target")</script>';
  report.meta.tagline = hostile;
  report.summary.headline = hostile;
  report.summary.review = hostile;
  report.routes[0].name = hostile;
  report.routes[0].path = hostile;
  report.routes[0].declaredGuard = hostile;
  report.routes[0].apis[0].url = hostile;
  report.routes[0].outcomes.mimic.state = hostile;
  report.findings[0].id = hostile;
  report.findings[0].title = hostile;
  report.findings[0].subtitle = hostile;
  report.findings[0].story = hostile;
  report.findings[0].route = hostile;
  report.findings[0].evidence.testedUrl = hostile;
  report.findings[0].evidence.variant = hostile;
  report.findings[0].evidence.state = hostile;
  report.findings[0].evidence.fault = hostile;
  report.findings[0].evidence.finalPath = hostile;
  report.findings[0].evidence.guardDeclared = hostile;
  report.findings[0].evidence.notes = hostile;
  report.findings[0].recommendation = hostile;
  report.echoes[0].url = hostile;
  report.echoes[0].title = hostile;
  report.echoes[0].note = hostile;
  report.echoes[0].markers = [hostile];
  report.echoes[0].recommendation = hostile;
  report.acts.ghost.label = hostile;
  report.acts.ghost.blurb = hostile;
  report.notes[0] = hostile;

  const html = renderReport(report);

  assert.ok(!html.includes(hostile), 'raw hostile payload must not appear');
  assert.ok(!html.includes('<script>alert("target")</script>'));
  assert.ok(!html.includes('onerror="alert(1)"'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'));
  assert.equal(countMatches(html, /<script\b/g), 1, 'only the static inline script may open');
  assert.equal(countMatches(html, /<\/script>/g), 1, 'only the static inline script may close');
  assert.equal(countMatches(html, /<style\b/g), 1, 'only one inline style block');
});

test('empty findings and echoes render the quiet-playbill states', () => {
  const report = structuredClone(sample);
  report.findings = [];
  report.echoes = [];
  report.notes = [];
  report.summary.verdict = 'sealed';
  report.summary.findings = 0;
  report.summary.echoes = 0;
  report.summary.critical = 0;
  report.summary.high = 0;
  report.summary.medium = 0;
  report.summary.low = 0;
  report.summary.byPersona = { ghost: 0, mimic: 0, mirage: 0, dream: 0, phantom: 0 };
  for (const key of Object.keys(report.acts)) { report.acts[key].findings = 0; }
  report.summary.headline = '今夜，帷幕纹丝未动。';

  const html = renderReport(report);

  assert.ok(html.includes('今晚无人破门'));
  assert.ok(html.includes('后台没有回声'));
  assert.ok(html.includes('SEALED'));
  assert.ok(html.includes('帷幕未裂'));
  assert.equal(countMatches(html, /<article class="finding-card/g), 0);
  assert.equal(countMatches(html, /<article class="echo-card/g), 0);
  assert.ok(html.includes('今晚没有路线') === false, 'routes are still present in this fixture');
  assert.ok(!html.includes('id="finding-filters"'), 'no filter bar when there is nothing to filter');
});

test('engine-style methods, skipped probes, and echo severity render cleanly', () => {
  const report = structuredClone(sample);
  report.routes[0].apis[0] = {
    url: '/api/admin/ledger',
    method: 'POST',
    status: 0,
    skipped: true,
    sensitive: false,
    markers: [],
    expectedProtected: true
  };
  report.routes[0].outcomes.mimic = {
    tested: false,
    skipped: true,
    reason: 'ghost-already-bypassed'
  };
  report.echoes[0].url = '/api/admin/export?scope=all';
  report.echoes[0].method = 'GET';
  report.echoes[0].severity = 'critical';

  const html = renderReport(report);

  assert.ok(html.includes('POST /api/admin/ledger'));
  assert.ok(html.includes('跳过探测'));
  assert.ok(html.includes('<small>HTTP</small>—'));
  assert.ok(html.includes('跳过 · 幽灵已破门，后续略过'));
  assert.ok(html.includes('GET /api/admin/export?scope=all'));
  assert.ok(!html.includes('GET GET '));
  assert.ok(html.includes('致命<small>CRITICAL</small>'));
});

test('an empty report object degrades gracefully', () => {
  const html = renderReport({});

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('<title>MIRAGE · 蜃楼 — 路由守卫的假面舞会</title>'));
  assert.ok(html.includes('目标未记录'));
  assert.ok(html.includes('未声明授权'));
  assert.ok(html.includes('今晚无人破门'));
  assert.ok(html.includes('后台没有回声'));
  assert.ok(html.includes('今晚没有路线'));
  assert.ok(html.includes('SEALED'));
});

test('the document is self-contained, motion-safe, and avoids banned browser APIs', () => {
  const html = renderReport(sample);
  const script = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';

  assert.ok(script.length > 100, 'expected a static inline script');
  assert.equal(countMatches(html, /<link\b/gi), 0);
  assert.equal(countMatches(html, /<img\b/gi), 0);
  assert.equal(countMatches(html, /<script\b[^>]*\bsrc=/gi), 0);
  assert.equal(countMatches(html, /@import\b/gi), 0);
  assert.equal(countMatches(html, /(?:src|href)\s*=\s*["']\s*https?:/gi), 0);
  assert.equal(countMatches(html, /url\(\s*["']?\s*https?:/gi), 0);

  assert.ok(!/\bwindow\.(?:alert|confirm|prompt)\s*\(/.test(script));
  assert.ok(!/(^|[^\w.])alert\s*\(/.test(script));
  assert.ok(!/\bfetch\s*\(/.test(script));
  assert.ok(!/\bXMLHttpRequest\b/.test(script));
  assert.ok(!/\blocalStorage\b/.test(script));
  assert.ok(!/\bsessionStorage\b/.test(script));
  assert.ok(!/\bindexedDB\b/.test(script));

  assert.ok(html.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('id="replay-curtain" type="button" hidden'));
  assert.ok(html.includes('id="stage-curtains"'));
});
