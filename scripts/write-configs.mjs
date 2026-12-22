import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDemoConfig } from '../demo/configs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demo = path.join(root, 'demo');
await mkdir(demo, { recursive: true });
for (const mode of ['vulnerable', 'hardened']) {
  const config = buildDemoConfig({ mode, target: 'http://127.0.0.1:4173' });
  await writeFile(path.join(demo, `mirage.${mode}.json`), JSON.stringify(config, null, 2) + '\n', 'utf8');
  console.log(`wrote demo/mirage.${mode}.json`);
}
