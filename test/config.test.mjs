import test from 'node:test';
import assert from 'node:assert/strict';
import { assertScope, endpointUrl, normalizeConfig, targetUrl } from '../src/config.mjs';

test('normalizeConfig normalizes routes, APIs and defaults', () => {
  const cfg = normalizeConfig({
    target: 'http://127.0.0.1:4173/',
    protectedRoutes: ['/admin/', '/vault'],
    publicRoutes: ['/', '/login'],
    routeApis: { '/admin/': ['/api/admin'] },
    apiEndpoints: [{ url: '/api/vault', sensitive: ['SECRET'] }],
  });
  assert.equal(cfg.target, 'http://127.0.0.1:4173');
  assert.deepEqual(cfg.protectedRoutes, ['/admin', '/vault']);
  assert.deepEqual(cfg.routeApis['/admin'], ['/api/admin']);
  assert.ok(cfg.apiEndpoints.some((e) => e.url === '/api/admin'), 'route APIs are added to probe list');
  assert.equal(cfg.apiEndpoints.find((e) => e.url === '/api/vault').sensitive[0], 'SECRET');
  assert.equal(cfg.scope.authorized, false);
  assert.deepEqual(cfg.acts, ['ghost', 'mimic', 'mirage', 'dream', 'phantom']);
});

test('CLI-style overrides win over config file values', () => {
  const cfg = normalizeConfig(
    { target: 'http://127.0.0.1:4173', settleMs: 900, acts: ['ghost'], maxVariants: 3 },
    { target: 'http://localhost:5000', settleMs: 50, acts: ['mimic', 'phantom'], maxVariants: 2 }
  );
  assert.equal(cfg.target, 'http://localhost:5000');
  assert.equal(cfg.settleMs, 50);
  assert.equal(cfg.maxVariants, 2);
  assert.deepEqual(cfg.acts, ['mimic', 'phantom']);
});

test('a non-local target requires both --authorized and an explicit allowHost', () => {
  const base = { target: 'https://stage.example.test', scope: { allowHosts: [] } };
  const unauthorized = normalizeConfig(base);
  assert.throws(() => assertScope(unauthorized), /without --authorized/i);

  const allowed = normalizeConfig({ ...base, scope: { allowHosts: ['stage.example.test'], authorized: true } });
  assert.doesNotThrow(() => assertScope(allowed));

  const notListed = normalizeConfig({ target: 'https://other.example.test', scope: { allowHosts: ['stage.example.test'], authorized: true } });
  assert.throws(() => assertScope(notListed), /not in scope/i);
});

test('localhost is always in scope, and target must be an origin', () => {
  const local = normalizeConfig({ target: 'http://127.0.0.1:4173' });
  assert.doesNotThrow(() => assertScope(local));
  assert.throws(() => normalizeConfig({ target: 'http://127.0.0.1:4173/app' }), /origin/i);
  assert.throws(() => normalizeConfig({ target: 'ftp://127.0.0.1/' }), /http\/https/i);
});

test('endpointUrl respects the allow list and ports', () => {
  const local = normalizeConfig({ target: 'http://127.0.0.1:4173' });
  assert.equal(endpointUrl(local, '/api/admin').href, 'http://127.0.0.1:4173/api/admin');
  assert.equal(endpointUrl(local, 'http://127.0.0.1:9999/x').hostname, '127.0.0.1');
  assert.equal(endpointUrl(local, 'https://evil.example/x'), null);

  const remoteUnauthorized = normalizeConfig({ target: 'https://stage.example.test' });
  assert.equal(endpointUrl(remoteUnauthorized, 'https://stage.example.test/api'), null);
  const remoteAuthorized = normalizeConfig({
    target: 'https://stage.example.test',
    scope: { allowHosts: ['stage.example.test'], authorized: true },
  });
  assert.equal(endpointUrl(remoteAuthorized, 'https://stage.example.test/api').href, 'https://stage.example.test/api');
  assert.equal(targetUrl(local, '/admin'), 'http://127.0.0.1:4173/admin');
});
