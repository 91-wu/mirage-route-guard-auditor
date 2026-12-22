#!/usr/bin/env node
// MIRAGE — a masquerade of route guards.
//   node bin/mirage.mjs demo [--mode vulnerable|hardened]
//   node bin/mirage.mjs dream --target <url> --config <file>
//   node bin/mirage.mjs --help
//
// Authorized security testing only. MIRAGE does not attack credentials or
// exfiltrate data; it observes guard decisions and probes configured endpoints.

import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgv, asList, formatDuration } from '../src/util.mjs';
import { ACT_META, ACT_ORDER, TAGLINE, TOOL, VERSION } from '../src/identity.mjs';
import {
  assertScope, describeScope, loadConfigFile, normalizeConfig,
} from '../src/config.mjs';
import { runAudit } from '../src/audit.mjs';
import { buildDemoConfig } from '../demo/configs.mjs';
import { startDemoServer } from '../demo/server.mjs';

const ROMAN = { ghost: 'I', mimic: 'II', mirage: 'III', dream: 'IV', phantom: 'V' };

const args = parseArgv(process.argv.slice(2));
const command = args._[0];
const useColor = Boolean(process.stdout.isTTY) && args.color !== false && !process.env.NO_COLOR;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = (text) => paint('1', text);
const dim = (text) => paint('2', text);
const gold = (text) => paint('38;5;179', text);
const red = (text) => paint('31', text);
const green = (text) => paint('32', text);
const italic = (text) => paint('3', text);

function line(text = '') { console.log(text); }

function banner(subtitle = '') {
  line('');
  line(gold('  ────────────────────────────────────────────────────────'));
  line(gold('    M I R A G E   ·   蜃 楼'));
  line(dim('    A MASQUERADE OF ROUTE GUARDS'));
  line(gold('  ────────────────────────────────────────────────────────'));
  line(`  ${italic(TAGLINE)}`);
  if (subtitle) line(dim(`  ${subtitle}`));
  line('');
}

function usage() {
  line(`${bold(TOOL)} ${VERSION} — a masquerade of route guards`);
  line('');
  line(`  ${italic(TAGLINE)}`);
  line('');
  line(bold('USAGE'));
  line('  node bin/mirage.mjs demo   [options]                 spin up the lab theatre and audit it');
  line('  node bin/mirage.mjs dream  --config <file> [options] audit an app you are authorized to test');
  line('');
  line(bold('DEMO OPTIONS'));
  line('  --mode <vulnerable|hardened>   which production to stage (default: vulnerable)');
  line('  --port <n>                     demo port (default: 0 = pick a free port)');
  line('  --host <addr>                  demo bind address (default: 127.0.0.1)');
  line('');
  line(bold('DREAM OPTIONS'));
  line('  --target <url>                 origin of the target (e.g. http://127.0.0.1:4173)');
  line('  --config <file>                JSON config describing routes, APIs and candidate state');
  line('');
  line(bold('COMMON OPTIONS'));
  line('  --out <dir>                    report directory (default: reports)');
  line('  --acts <a,b,c>                 ghost,mimic,mirage,dream,phantom (default: all)');
  line('  --headed                       show the browser window (default: headless)');
  line('  --browser <path>               explicit Edge/Chrome executable');
  line('  --authorized                   confirm written authorization for a non-local target');
  line('  --settle <ms>                  extra wait after each navigation (default: config or 420)');
  line('  --max-variants <n>             Mirage path variants per route (default: 8)');
  line('  --verbose                      browser and audit diagnostics');
  line('  --no-color                     no ANSI colour');
  line('  --open                         open the HTML report in the default browser');
  line('');
  line(bold('SAFETY'));
  line('  Localhost targets are always allowed. Any other host is rejected unless it is');
  line('  listed in scope.allowHosts AND --authorized is supplied. Use this only against');
  line('  systems you own or have explicit written permission to test.');
  line('');
  line(bold('EXAMPLES'));
  line('  node bin/mirage.mjs demo --mode vulnerable --out reports/vulnerable');
  line('  node bin/mirage.mjs demo --mode hardened   --out reports/hardened');
  line('  node bin/mirage.mjs dream --target http://127.0.0.1:4173 --config demo/mirage.vulnerable.json');
  line('');
}

function rel(p) {
  if (!p) return '';
  const r = path.relative(process.cwd(), p);
  return r && !r.startsWith('..') ? r : p;
}

function openPath(target) {
  if (!target) return;
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const argsFor = process.platform === 'win32' ? ['/c', 'start', '', target] : [target];
  try { spawn(cmd, argsFor, { stdio: 'ignore', detached: true, windowsHide: true }).unref(); } catch { /* ignore */ }
}

function printSummary(report, files) {
  const s = report.summary;
  line('');
  if (s.verdict === 'sealed') {
    line(green(`  ${bold('今晚无人破门。')} 帷幕、门锁与后台回声都通过了检查。`));
  } else {
    line(gold(`  ${bold(s.headline)}`));
    line(`  裂缝 ${s.findings}（${[
      s.critical ? `critical ${s.critical}` : null,
      s.high ? `high ${s.high}` : null,
      s.medium ? `medium ${s.medium}` : null,
      s.low ? `low ${s.low}` : null,
    ].filter(Boolean).join(' · ') || '无'}）  ·  后台回声 ${s.echoes}`);
    if (s.review) line(`  ${italic(s.review)}`);
  }
  if (report.findings.length) {
    line('');
    line(dim('  裂缝清单'));
    for (const f of report.findings.slice(0, 12)) {
      const colour = f.severity === 'critical' ? red : f.severity === 'medium' ? gold : bold;
      line(`    ${colour(f.severity.padEnd(8))} ${f.id}  ${f.title}`);
    }
    if (report.findings.length > 12) line(dim(`    … 以及另外 ${report.findings.length - 12} 道裂缝`));
  }
  if (report.echoes.length) {
    line('');
    line(dim('  后台回声'));
    for (const e of report.echoes.slice(0, 12)) {
      line(`    ${e.status}  ${e.method || 'GET'} ${e.url}${e.sensitive ? dim('  ← 敏感标记: ' + e.markers.join(', ')) : ''}`);
    }
  }
  line('');
  line(dim(`  用时 ${formatDuration(report.meta.durationMs)} · 浏览器 ${report.meta.browser} · 模式 ${report.meta.mode}`));
  if (files?.html) {
    line(`  ${bold('报告')}  ${rel(files.html)}`);
    line(dim(`          ${pathToFileURL(files.html).href}`));
  } else if (files?.json) {
    line(`  ${bold('JSON')}  ${rel(files.json)}`);
  }
  line('');
}

function makeProgress({ quiet = false } = {}) {
  let actStart = 0;
  return (event) => {
    switch (event.type) {
      case 'phase':
        if (args.verbose) line(dim(`  · ${event.phase}`));
        break;
      case 'browser':
        if (args.verbose) line(dim(`  · browser ${event.version} (${event.executable})`));
        break;
      case 'routes':
        actStart = Date.now();
        line(dim(`  · 发现 ${event.count} 扇门${event.ok ? '' : '（运行时发现失败，使用配置/链接）'}`));
        break;
      case 'act:start': {
        const meta = ACT_META[event.act];
        line('');
        line(gold(`  ── Act ${ROMAN[event.act]} · ${meta.label} ${meta.en}`));
        line(dim(`     ${meta.blurb}`));
        actStart = Date.now();
        break;
      }
      case 'test': {
        const pass = event.blocked;
        let detail = '';
        if (event.act === 'ghost') {
          if (event.blocked && event.finalPath) detail = `  → ${event.finalPath}`;
        } else if (event.act === 'mimic') {
          if (event.state) detail = `  state: ${event.state}`;
        } else if (event.act === 'mirage') {
          if (Array.isArray(event.bypassed) && event.bypassed.length) detail = `  变体: ${event.bypassed.join('、')}`;
          else if (event.variants) detail = `  ${event.variants} 种写法均被拦住`;
        } else if (event.act === 'dream') {
          if (event.fault) detail = `  fault: ${event.fault}`;
        }
        let mark;
        if (event.act === 'ghost' && event.public) mark = event.blocked ? red('误拦') : dim('公开');
        else mark = pass ? green('拦住') : red('放行!');
        line(`     ${mark}  ${event.route}${dim(detail)}`);
        break;
      }
      case 'act:done': {
        const took = actStart ? `  ${dim(`(${((Date.now() - actStart) / 1000).toFixed(1)}s)`)}` : '';
        if (event.act === 'phantom') {
          line(`     ${dim(`幕落：探测 ${event.tests} 个接口，听到 ${event.findings} 声回声`)}${took}`);
        } else {
          line(`     ${dim(`幕落：${event.tests} 次试探，${event.findings} 处裂缝`)}${took}`);
        }
        break;
      }
      case 'warning':
        if (!quiet) line(`  ${gold('!')} ${event.message}`);
        break;
      case 'note':
        if (args.verbose) line(dim(`  · ${event.message}`));
        break;
      case 'done':
        break;
      default:
        break;
    }
  };
}

async function runCommonAudit(cfg, { outDir, demo }) {
  const scope = describeScope(cfg);
  if (args.verbose) line(dim(`  scope: ${JSON.stringify(scope)}`));
  let demoServer = null;
  if (demo) demoServer = demo;
  const result = await runAudit({
    config: cfg,
    outDir,
    headed: Boolean(args.headed),
    browserPath: typeof args.browser === 'string' ? args.browser : undefined,
    verbose: Boolean(args.verbose),
    onProgress: makeProgress(),
  });
  printSummary(result.report, result.files);
  if (args.open && result.files.html) openPath(result.files.html);
  return result;
}

async function commandDemo() {
  const mode = args.mode === 'hardened' ? 'hardened' : 'vulnerable';
  if (mode !== args.mode && args.mode) line(gold(`  unknown mode "${args.mode}", staging vulnerable`));
  const host = typeof args.host === 'string' ? args.host : '127.0.0.1';
  const port = Number(args.port ?? 0) || 0;
  const outDir = path.resolve(typeof args.out === 'string' ? args.out : 'reports');
  const demo = await startDemoServer({ mode, host, port });
  banner(`MIRAGE THEATRE · ${mode.toUpperCase()} · ${demo.url}`);
  line(dim('  正在为本地演示站点搭台。只有这个本地地址会被访问。'));
  if (args.verbose) line(dim(`  demo server: ${demo.url} (${mode})`));
  try {
    const cfg = normalizeConfig(buildDemoConfig({ mode, target: demo.url }), {
      target: demo.url,
      mode,
      authorized: true,
      acts: asList(args.acts).length ? asList(args.acts) : undefined,
      settleMs: args.settle !== undefined ? Number(args.settle) : undefined,
      maxVariants: args['max-variants'] !== undefined ? Number(args['max-variants']) : undefined,
      allowHosts: [host],
    });
    assertScope(cfg);
    await runCommonAudit(cfg, { outDir, demo });
    line(dim('  剧场已谢幕（本地演示服务器已关闭）。'));
  } finally {
    await demo.close();
  }
}

async function commandDream() {
  const raw = typeof args.config === 'string' ? await loadConfigFile(args.config) : {};
  const target = typeof args.target === 'string' ? args.target : raw.target;
  if (!target) {
    throw new Error('No target. Pass --target <url> or put "target" in the config file.');
  }
  const outDir = path.resolve(typeof args.out === 'string' ? args.out : 'reports');
  const cfg = normalizeConfig(raw, {
    target,
    mode: typeof args.mode === 'string' ? args.mode : undefined,
    acts: asList(args.acts).length ? asList(args.acts) : undefined,
    settleMs: args.settle !== undefined ? Number(args.settle) : undefined,
    maxVariants: args['max-variants'] !== undefined ? Number(args['max-variants']) : undefined,
    authorized: args.authorized === true ? true : undefined,
    allowHosts: [],
  });
  assertScope(cfg);
  banner(`MIRAGE · dream · ${cfg.target}`);
  line(dim(`  授权范围：${describeScope(cfg).allowHosts.join(', ')} · 仅限你拥有或已获书面授权的系统`));
  await runCommonAudit(cfg, { outDir });
}

async function main() {
  if (args.help || args.h || command === 'help') { usage(); return; }
  if (args.version || args.v) { line(`${TOOL} ${VERSION}`); return; }
  if (!command) { usage(); return; }
  if (command === 'demo') { await commandDemo(); return; }
  if (command === 'dream') { await commandDream(); return; }
  line(red(`Unknown command: ${command}`));
  line('');
  usage();
  process.exitCode = 1;
}

try {
  await main();
} catch (err) {
  line('');
  line(red(`✖ ${err?.message || err}`));
  if (args.verbose && err?.stack) line(dim(err.stack));
  process.exitCode = 1;
}
