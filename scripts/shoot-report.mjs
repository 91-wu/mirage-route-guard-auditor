// Capture the masquerade report as a set of viewport screenshots.
//   node scripts/shoot-report.mjs reports/vulnerable/masquerade-report.html docs/shots-vulnerable
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from '../src/browser.mjs';
import { sleep } from '../src/util.mjs';

const reportPath = path.resolve(process.argv[2] || 'reports/vulnerable/masquerade-report.html');
const outDir = path.resolve(process.argv[3] || 'docs/shots');
const prefix = process.argv[4] || '';
await mkdir(outDir, { recursive: true });

const browser = await launchBrowser({ settleMs: 250 });
try {
  const page = browser.page;
  const reportUrl = pathToFileURL(reportPath).href;

  async function setViewport(width, height, mobile = false) {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: mobile ? 2 : 1, mobile,
    });
  }
  await setViewport(1440, 1000, false);
  await page.navigate(reportUrl);
  await sleep(1800);
  for (const name of ['hero', 'cast', 'performance', 'findings', 'echoes', 'critic']) {
    if (name === 'hero') {
      await page.screenshot(path.join(outDir, `${prefix}hero.png`));
      console.log(`${name.padEnd(12)} ${path.join(outDir, `${prefix}hero.png`)}`);
      continue;
    }
    await page.evaluate(`document.querySelector(${JSON.stringify('#' + name)})?.scrollIntoView({ behavior: 'instant', block: 'start' })`);
    await sleep(1200);
    await page.screenshot(path.join(outDir, `${prefix}${name}.png`));
    console.log(`${name.padEnd(12)} ${path.join(outDir, `${prefix}${name}.png`)}`);
  }

  // A mobile view of the hero and the finding list.
  await setViewport(390, 844, true);
  await page.navigate(reportUrl);
  await sleep(1800);
  await page.screenshot(path.join(outDir, `${prefix}mobile-hero.png`));
  console.log(`mobile-hero  ${path.join(outDir, `${prefix}mobile-hero.png`)}`);
  await page.evaluate("document.querySelector('#findings')?.scrollIntoView({ behavior: 'instant', block: 'start' })");
  await sleep(1200);
  await page.screenshot(path.join(outDir, `${prefix}mobile-findings.png`));
  console.log(`mobile-find ${path.join(outDir, `${prefix}mobile-findings.png`)}`);

  if (page.lastException) console.error('[shoot] page exception:', page.lastException);
} finally {
  await browser.close();
}
