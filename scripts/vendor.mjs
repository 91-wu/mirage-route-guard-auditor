// Re-downloads the browser builds used by the demo theatre.
// Source: https://unpkg.com/ (Vue and Vue Router are MIT licensed).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'demo', 'vendor');
await mkdir(vendor, { recursive: true });

const files = [
  ['vue.global.prod.js', 'https://unpkg.com/vue@3/dist/vue.global.prod.js'],
  ['vue-router.global.prod.js', 'https://unpkg.com/vue-router@4/dist/vue-router.global.prod.js'],
  ['VUE-LICENSE.txt', 'https://unpkg.com/vue@3/LICENSE'],
  ['VUE-ROUTER-LICENSE.txt', 'https://unpkg.com/vue-router@4/LICENSE'],
];

for (const [name, url] of files) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const body = await res.text();
  await writeFile(path.join(vendor, name), body);
  console.log(`${name.padEnd(28)} ${(body.length / 1024).toFixed(1)} KiB`);
}
