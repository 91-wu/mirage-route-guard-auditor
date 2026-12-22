// Stage the generated reports for GitHub Pages.
//   node scripts/stage-pages.mjs
// Publishes the vulnerable show at / and the hardened control at /hardened.html.
import { copyFile, writeFile } from 'node:fs/promises';
import { stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('.');
const sources = [
  ['reports/vulnerable/masquerade-report.html', 'docs/index.html'],
  ['reports/hardened/masquerade-report.html', 'docs/hardened.html'],
];
for (const [from, to] of sources) {
  const src = path.join(root, from);
  await stat(src);
  await copyFile(src, path.join(root, to));
  console.log(`${from} -> ${to}`);
}
await writeFile(path.join(root, 'docs', '.nojekyll'), '');
console.log('docs/.nojekyll written');
