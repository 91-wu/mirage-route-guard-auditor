import test from 'node:test';
import assert from 'node:assert/strict';
import { pathVariants, severityForBypass, recommendationFor } from '../src/variants.mjs';

test('Mirage proposes case, trailing-slash, encoding and parser-mismatch variants', () => {
  const variants = pathVariants('/admin');
  const paths = variants.map((v) => v.path);
  assert.ok(paths.includes('/Admin'), 'expected capitalized case variant');
  assert.ok(paths.includes('/ADMIN'), 'expected uppercase variant');
  assert.ok(paths.includes('/admin/'), 'expected trailing-slash variant');
  assert.ok(paths.some((p) => p.startsWith('/%61')), 'expected percent-encoded variant');
  assert.ok(variants.some((v) => v.kind === 'query'));
  assert.ok(!paths.includes('/admin'), 'original path is not a variant');
  assert.equal(new Set(paths).size, paths.length, 'variants should be unique');
  for (const p of paths) assert.ok(p.startsWith('/') && !p.startsWith('//'), `unsafe variant: ${p}`);
});

test('Mirage respects max and ignores the root path', () => {
  assert.deepEqual(pathVariants('/'), []);
  assert.equal(pathVariants('/a/b/c', { max: 2 }).length, 2);
  assert.equal(pathVariants('/admin', { max: 0 }).length, 0);
});

test('severity policy separates a broken curtain from a broken server', () => {
  assert.equal(severityForBypass({ kind: 'ghost-unguarded', apis: [] }), 'high');
  assert.equal(severityForBypass({ kind: 'mimic', apis: [] }), 'medium');
  assert.equal(severityForBypass({ kind: 'mimic', apis: [{ exposed: false }] }), 'medium');
  assert.equal(severityForBypass({ kind: 'mimic', apis: [{ exposed: true }] }), 'critical');
  assert.equal(severityForBypass({ kind: 'ghost-protected', apis: [{ exposed: true }] }), 'critical');
});

test('recommendations always return something actionable', () => {
  for (const kind of ['ghost-unguarded', 'ghost-protected', 'mimic', 'mirage', 'dream']) {
    const text = recommendationFor(kind);
    assert.ok(text.length > 20);
    assert.match(text, /服务器|守卫/);
  }
});
