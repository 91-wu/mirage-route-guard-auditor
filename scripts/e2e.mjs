// End-to-end regression: both demo productions, in a real headless browser.
//   node scripts/e2e.mjs
// Requires a Chromium-family browser (Edge/Chrome). Run it in a normal desktop
// session; a very restrictive sandbox may block the browser's local IPC.
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { startDemoServer } from '../demo/server.mjs';
import { buildDemoConfig } from '../demo/configs.mjs';
import { normalizeConfig } from '../src/config.mjs';
import { runAudit } from '../src/audit.mjs';

const outRoot = path.resolve('.tmp', 'e2e');

async function auditMode(mode) {
  const demo = await startDemoServer({ mode, host: '127.0.0.1', port: 0 });
  try {
    const cfg = normalizeConfig(buildDemoConfig({ mode, target: demo.url }), {
      target: demo.url,
      mode,
      authorized: true,
    });
    const outDir = path.join(outRoot, mode);
    const result = await runAudit({ config: cfg, outDir, onProgress: () => {} });
    return { report: result.report, files: result.files, target: demo.url };
  } finally {
    await demo.close();
  }
}

async function main() {
  await mkdir(outRoot, { recursive: true });

  console.log('· vulnerable production');
  const vuln = await auditMode('vulnerable');
  const r1 = vuln.report;
  assert.equal(r1.summary.verdict, 'cracks');
  assert.equal(r1.summary.findings, 5, 'vulnerable findings');
  assert.equal(r1.summary.echoes, 2, 'vulnerable echoes');
  assert.equal(r1.summary.critical, 3);
  assert.equal(r1.summary.medium, 2);
  assert.equal(r1.summary.routeCount, 6);
  assert.equal(r1.summary.protectedCount, 4);
  assert.equal(r1.acts.ghost.tests, 6);
  assert.equal(r1.acts.mimic.findings, 2);
  assert.equal(r1.acts.mirage.findings, 1);
  assert.equal(r1.acts.dream.findings, 1);
  assert.equal(r1.acts.phantom.echoes, 2);
  assert.ok(r1.findings.some((f) => f.persona === 'ghost' && f.route === '/omega'), 'ghost /omega');
  assert.ok(r1.findings.some((f) => f.persona === 'mimic' && f.route === '/admin'), 'mimic /admin');
  assert.ok(r1.findings.some((f) => f.persona === 'mimic' && f.route === '/vault'), 'mimic /vault');
  assert.ok(r1.findings.some((f) => f.persona === 'mirage' && f.route === '/admin' && f.evidence.variant === '/Admin'), 'mirage /Admin');
  assert.ok(r1.findings.some((f) => f.persona === 'dream' && f.route === '/dream' && f.evidence.fault === 'HTTP 500'), 'dream /dream');
  assert.deepEqual(r1.echoes.map((e) => e.url).sort(), ['/api/admin', '/api/omega']);
  assert.ok(r1.notes.some((n) => n.includes('mirage.session')), 'ghost-discovered storage key is in notes');
  assert.ok(r1.acts.mimic.keysUsed.includes('mirage.session'), 'mimic auto-key discovery');
  assert.equal(r1.routes.find((r) => r.path === '/admin').declaredGuard.includes('路径前缀'), true);
  assert.equal(r1.routes.find((r) => r.path === '/omega').outcomes.mimic.reason, 'ghost-already-bypassed');
  const heroHtml = await readFile(vuln.files.html, 'utf8');
  assert.match(heroHtml, /MIRAGE/);
  assert.match(heroHtml, /拟态寄居/);
  assert.match(heroHtml, /后台回声/);

  console.log('· hardened production');
  const hard = await auditMode('hardened');
  const r2 = hard.report;
  assert.equal(r2.summary.verdict, 'sealed');
  assert.equal(r2.summary.findings, 0, 'hardened findings');
  assert.equal(r2.summary.echoes, 0, 'hardened echoes');
  assert.equal(r2.summary.routeCount, 6);
  assert.equal(r2.summary.protectedCount, 4);
  assert.ok(r2.acts.ghost.tests >= 6);
  assert.ok(r2.acts.mimic.tests > 0, 'mimic still exercises server-backed guards');
  assert.ok(r2.acts.mirage.tests > 0);
  assert.ok(r2.acts.dream.tests > 0);
  assert.ok(r2.routes.filter((r) => r.protected).every((r) => r.outcomes.ghost.blocked), 'every protected route held against ghost');
  const sealedHtml = await readFile(hard.files.html, 'utf8');
  assert.match(sealedHtml, /今晚无人破门/);
  assert.match(sealedHtml, /后台没有回声/);

  console.log('E2E OK — vulnerable: 5 cracks / 2 echoes; hardened: 0 / 0');
  await rm(outRoot, { recursive: true, force: true });
}

try {
  await main();
} catch (err) {
  console.error('E2E FAILED:', err);
  process.exitCode = 1;
}
