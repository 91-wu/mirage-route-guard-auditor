// Configs for the two demo productions.
// The auditor can also run against your own app with a config of this shape.

export function buildDemoConfig({ mode = 'vulnerable', target = 'http://127.0.0.1:4173' } = {}) {
  const hardened = mode === 'hardened';
  return {
    target,
    mode,
    scope: {
      authorized: true,
      allowHosts: ['127.0.0.1', 'localhost', '::1'],
    },
    publicRoutes: ['/', '/login'],
    protectedRoutes: ['/admin', '/vault', '/dream', '/omega'],
    ignoreRoutes: ['/:pathMatch(.*)*'],
    routes: [],
    markerSelector: '[data-mirage-route]',
    markerAttribute: 'data-mirage-route',
    settleMs: 420,
    maxVariants: 8,
    acts: ['ghost', 'mimic', 'mirage', 'dream', 'phantom'],
    mimic: {
      // Vulnerable mode: let the ghost's recorded storage reads choose the
      // keys (the mimic keys off what the guard actually touches).
      // Hardened mode: the guard no longer reads localStorage, so pin the key
      // here to still exercise the mimic against the server-backed guard.
      keys: hardened ? ['mirage.session'] : [],
      values: [
        '{"role":"admin"}',
        '{"user":"mirage","role":"admin"}',
        'admin',
        'true',
        '1',
      ],
      states: [],
    },
    dream: {
      authEndpoints: ['/api/session'],
      faults: ['status-500', 'network-error'],
    },
    routeApis: {
      '/admin': ['/api/admin'],
      '/vault': ['/api/vault'],
      '/dream': ['/api/dream'],
      '/omega': ['/api/omega'],
    },
    routeGuards: hardened
      ? {
          '/admin': 'meta.requiresAuth + role admin → /api/session',
          '/vault': 'meta.requiresAuth + role admin → /api/session',
          '/dream': 'meta.requiresAuth → /api/session（fail-closed）',
          '/omega': 'meta.requiresAuth → /api/session',
        }
      : {
          '/admin': '旧式路径前缀 /admin（大小写敏感，无 meta 声明）',
          '/vault': 'meta.requiresAuth + meta.role = admin（读 localStorage）',
          '/dream': 'meta.requiresAuth + verifyWithServer（只把 401 当拒绝）',
          '/omega': '无（未声明守卫）',
        },
    apiEndpoints: [
      { url: '/api/admin', sensitive: ['MIRAGE_ADMIN'], expectedProtected: true },
      { url: '/api/omega', sensitive: ['MIRAGE_OMEGA'], expectedProtected: true },
      { url: '/api/vault', sensitive: ['MIRAGE_VAULT'], expectedProtected: true },
      { url: '/api/dream', sensitive: ['MIRAGE_DREAM'], expectedProtected: true },
    ],
    notes: [
      hardened
        ? '这是 hardened 演出：守卫改问服务器，所有演示接口都要求真实的服务器会话。'
        : '这是 vulnerable 演出：守卫相信本地状态，部分接口忘了检票；请不要把这种写法带进生产环境。',
      '演示站点的会话只存在于当前服务器进程内；重启剧场会让所有观众退场。',
    ],
  };
}
