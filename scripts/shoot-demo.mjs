// Capture the demo theatre pages for the docs.
//   node scripts/shoot-demo.mjs
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { startDemoServer } from '../demo/server.mjs';
import { launchBrowser } from '../src/browser.mjs';
import { sleep } from '../src/util.mjs';

const outDir = path.resolve('docs/screenshots');
await mkdir(outDir, { recursive: true });
const demo = await startDemoServer({ mode: 'vulnerable', host: '127.0.0.1', port: 0 });
const browser = await launchBrowser({ trackOrigin: demo.url, settleMs: 300 });
try {
  const page = browser.page;
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.navigate(demo.url + '/');
  await sleep(600);
  await page.screenshot(path.join(outDir, 'demo-home.png'));
  console.log('demo-home.png');
  await page.navigate(demo.url + '/login');
  await sleep(700);
  await page.screenshot(path.join(outDir, 'demo-login.png'));
  console.log('demo-login.png');
} finally {
  await browser.close();
  await demo.close();
}
