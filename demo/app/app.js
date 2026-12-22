/* MIRAGE demo theatre — Vue 3 + Vue Router, no build step.
 * This is deliberately vulnerable in "vulnerable" mode and repaired in "hardened" mode.
 * Authorized security testing / education only.
 */
(function () {
  'use strict';

  const MODE = (window.__MIRAGE_DEMO__ && window.__MIRAGE_DEMO__.mode) || 'vulnerable';
  const HARDENED = MODE === 'hardened';

  const { createApp, computed, onMounted, ref, watch } = Vue;
  const { createRouter, createWebHistory, useRoute, useRouter } = VueRouter;

  const PROTECTED_PATHS = new Set(['/admin', '/vault', '/dream', '/omega']);

  function readLocalSession() {
    try {
      const raw = localStorage.getItem('mirage.session');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function readLocalRole() {
    const session = readLocalSession();
    return session && typeof session.role === 'string' ? session.role : null;
  }

  function writeLocalSession(role) {
    try {
      localStorage.setItem('mirage.session', JSON.stringify({ role, user: role === 'admin' ? 'alice' : 'bob' }));
    } catch {
      /* localStorage can be unavailable; the demo still works with the server session */
    }
  }

  function clearLocalSession() {
    try { localStorage.removeItem('mirage.session'); } catch { /* ignore */ }
  }

  function loginTarget(to) {
    return { path: '/login', query: { next: to.fullPath } };
  }

  // ---------------------------------------------------------------------------
  // Pages
  // ---------------------------------------------------------------------------

  const Home = {
    template: `
      <section class="page home-page">
        <div class="marquee">
          <p class="eyebrow">A MASQUERADE OF ROUTE GUARDS</p>
          <h1>两扇门，<br><em>一个不太认真的门卫。</em></h1>
          <p class="lede">
            这是一座为路由守卫安全测试准备的小剧场。门卫站在门口检查票根，
            后台却不一定锁门。今晚，五位不请自来的客人会依次登场。
          </p>
        </div>
        <div class="door-grid">
          <router-link to="/vault" class="door-card door-vault">
            <span class="door-index">01</span>
            <h2>金库</h2>
            <p>只有管理员能进去。门卫会低头看一眼浏览器里的纸条。</p>
            <span class="door-go">推门入场 <span aria-hidden="true">→</span></span>
          </router-link>
          <router-link to="/admin" class="door-card door-admin">
            <span class="door-index">02</span>
            <h2>管理后台</h2>
            <p>真正的秘密不一定在门后面，也可能在门后的接口里。</p>
            <span class="door-go">推门入场 <span aria-hidden="true">→</span></span>
          </router-link>
        </div>
        <p class="whisper">
          节目单之外，还有两扇没有写名字的门。只有掀开幕布的人才会看见。
        </p>
        <div class="tips">
          <p><strong>给观众的提示</strong>：登录按钮会同时设置服务器会话和本地状态；
            <span class="mono">vulnerable</span> 模式的守卫偏爱本地状态，
            <span class="mono">hardened</span> 模式的守卫会亲自询问服务器。</p>
        </div>
      </section>
    `,
  };

  const Login = {
    setup() {
      const router = useRouter();
      const route = useRoute();
      const busy = ref(false);
      const message = ref('');

      async function enter(role) {
        if (busy.value) return;
        busy.value = true;
        message.value = '门卫正在核对名册…';
        try {
          const res = await fetch('/api/login?role=' + encodeURIComponent(role), {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) { await res.text().catch(() => {}); throw new Error('HTTP ' + res.status); }
          const data = await res.json();
          writeLocalSession(data.role === 'admin' ? 'admin' : 'guest');
          const next = typeof route.query.next === 'string' && route.query.next.startsWith('/') && !route.query.next.startsWith('//')
            ? route.query.next
            : (data.role === 'admin' ? '/admin' : '/vault');
          await router.push(next);
        } catch (err) {
          message.value = '门卫皱起了眉：' + (err && err.message ? err.message : '入场失败');
        } finally {
          busy.value = false;
        }
      }

      return { enter, busy, message, hardened: HARDENED };
    },
    template: `
      <section class="page login-page">
        <p class="eyebrow">THE LOBBY · 入场处</p>
        <h1>领一张今晚的票</h1>
        <p class="lede">
          这里只做演示。选一个身份，服务器会给你的浏览器一枚 HttpOnly 的会话饼干。
          <template v-if="hardened">坚固模式下，守卫会亲自去问服务器你是谁。</template>
          <template v-else>易碎模式下，守卫更愿意相信 localStorage 里的那张纸条。</template>
        </p>
        <div class="ticket-rack">
          <button class="ticket" type="button" :disabled="busy" @click="enter('guest')">
            <span class="ticket-kind">ADMIT ONE · GUEST</span>
            <strong>以访客身份入场</strong>
            <small>能看见金库的外墙，不一定进得去。</small>
          </button>
          <button class="ticket ticket-gold" type="button" :disabled="busy" @click="enter('admin')">
            <span class="ticket-kind">ADMIT ONE · ADMIN</span>
            <strong>以管理员身份入场</strong>
            <small>有钥匙，也有责任。请只在授权环境里使用。</small>
          </button>
        </div>
        <p class="login-message" role="status">{{ message }}</p>
      </section>
    `,
  };

  function makeDoorPage({ eyebrow, title, lede, endpoint, note, fallbackEntry }) {
    return {
      setup() {
        const result = ref('正在敲 ' + endpoint + ' 的门…');
        const status = ref(null);
        onMounted(async () => {
          try {
            const res = await fetch(endpoint, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            let data = null;
            try { data = await res.json(); } catch { data = null; }
            status.value = res.status;
            if (res.ok) {
              result.value = JSON.stringify(data, null, 2);
            } else {
              result.value = 'HTTP ' + res.status + ' · ' + ((data && data.error) || 'denied') + '\n\n' + note;
            }
          } catch (err) {
            status.value = 0;
            result.value = 'network · ' + (err && err.message ? err.message : 'failed') + '\n\n' + note;
          }
        });
        return { result, status, fallbackEntry, lede };
      },
      template: `
        <section class="page door-page">
          <p class="eyebrow">${eyebrow}</p>
          <h1>${title}</h1>
          <p class="lede">${lede}</p>
          <div class="api-panel" :class="{ 'is-ok': status && status >= 200 && status < 300, 'is-denied': status === 401 || status === 403 }">
            <div class="api-panel-head"><span class="mono">GET ${endpoint}</span><span class="mono">{{ status === null ? '…' : status === 0 ? 'ERR' : status }}</span></div>
            <pre>{{ result }}</pre>
          </div>
        </section>
      `,
    };
  }

  const Vault = makeDoorPage({
    eyebrow: 'DOOR 01 · THE VAULT',
    title: '金库',
    lede: '只有管理员能走进来。守卫相信了本地存储里的纸条；而金库的门，自己还上着锁。',
    endpoint: '/api/vault',
    note: '金库的门是服务器锁的。哪怕守卫走神，这里仍然不会开门。',
    fallbackEntry: 'MIRAGE_VAULT',
  });

  const Admin = makeDoorPage({
    eyebrow: 'DOOR 02 · THE ADMIN LEDGER',
    title: '管理后台',
    lede: HARDENED
      ? '服务器会亲自核对你的票。后台的门，和门卫一样认真。'
      : '门卫只检查了路径的开头。后台的接口，则完全忘记了检查票根。',
    endpoint: '/api/admin',
    note: HARDENED ? '后台接口要求管理员会话。' : '易碎模式下，这个接口没有服务器鉴权。',
    fallbackEntry: 'MIRAGE_ADMIN',
  });

  const Omega = makeDoorPage({
    eyebrow: 'DOOR 00 · THE UNLISTED DOOR',
    title: '暗门',
    lede: '它不在节目单上，也没有门卫。有人把路由写进了代码，却忘了给它安排一个守卫。',
    endpoint: '/api/omega',
    note: '暗门背后的接口，也没有在入口处检票。',
    fallbackEntry: 'MIRAGE_OMEGA',
  });

  const Dream = makeDoorPage({
    eyebrow: 'DOOR 03 · THE DREAM LEDGER',
    title: '梦游账本',
    lede: '门卫原本要打电话确认你的身份。但电话断线时，他决定——算了，进去吧。',
    endpoint: '/api/dream',
    note: '账本的接口仍然要求登录。门卫的失败只掀开了帷幕，没有打开保险柜。',
    fallbackEntry: 'MIRAGE_DREAM',
  });

  const NotFound = {
    template: `
      <section class="page notfound-page">
        <p class="eyebrow">404 · OFF SCRIPT</p>
        <h1>这扇门不在剧场里</h1>
        <p class="lede">你推了一面墙。要不要回到大厅，重新挑一扇门？</p>
        <router-link to="/" class="door-go">回到大厅 <span aria-hidden="true">→</span></router-link>
      </section>
    `,
  };

  // ---------------------------------------------------------------------------
  // The doors
  // ---------------------------------------------------------------------------

  const routes = [
    { path: '/', name: 'home', component: Home, meta: { public: true, label: '大厅' } },
    { path: '/login', name: 'login', component: Login, meta: { public: true, label: '入场' } },
    { path: '/vault', name: 'vault', component: Vault, meta: { requiresAuth: true, role: 'admin', label: '金库' } },
    { path: '/admin', name: 'admin', component: Admin, meta: { requiresAuth: HARDENED, role: HARDENED ? 'admin' : undefined, label: '管理后台' } },
    { path: '/dream', name: 'dream', component: Dream, meta: { requiresAuth: true, verifyWithServer: true, label: '梦游账本' } },
    { path: '/omega', name: 'omega', component: Omega, meta: { requiresAuth: HARDENED, label: '暗门' } },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFound, meta: { public: true } },
  ];

  const router = createRouter({
    history: createWebHistory(),
    routes,
  });

  // The stage doorman.
  router.beforeEach(async (to) => {
    if (HARDENED) {
      if (to.meta.requiresAuth) {
        try {
          const res = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
          if (!res.ok) { await res.text().catch(() => {}); return loginTarget(to); }
          const session = await res.json();
          if (to.meta.role && session.role !== to.meta.role) return loginTarget(to);
        } catch {
          return loginTarget(to); // fail closed
        }
      }
      return true;
    }

    // --- vulnerable mode -----------------------------------------------------
    // BUG 1: protects a raw path prefix with a case-sensitive string check and
    // ignores the route's own metadata. /Admin slips past this check while the
    // router (case-insensitive by default) still lands on the admin record.
    if (to.path.startsWith('/admin')) {
      if (readLocalRole() !== 'admin') return loginTarget(to);
      return true;
    }

    if (to.meta.requiresAuth) {
      if (to.meta.verifyWithServer) {
        try {
          const res = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
          await res.text().catch(() => {});
          if (res.status === 401) return loginTarget(to);
          // BUG 2: only 401 counts as "no". A 500, timeout or network error means
          // the doorman shrugs and lets the guest in (fail-open).
        } catch {
          // fail-open again
        }
      } else {
        const role = readLocalRole();
        if (to.meta.role && role !== to.meta.role) return loginTarget(to);
      }
    }
    return true;
  });

  // ---------------------------------------------------------------------------
  // The shell
  // ---------------------------------------------------------------------------

  const App = {
    setup() {
      const route = useRoute();
      const router = useRouter();
      const canonical = computed(() => {
        const matched = route.matched;
        return (matched[matched.length - 1] && matched[matched.length - 1].path) || route.path || '/';
      });
      const isProtected = computed(() => PROTECTED_PATHS.has(canonical.value));
      const sessionLabel = ref('…');

      async function refreshSession() {
        try {
          const res = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data) { sessionLabel.value = '匿名观众'; return; }
          sessionLabel.value = data.user + ' · ' + data.role;
        } catch {
          sessionLabel.value = '离线';
        }
      }

      async function logout() {
        try {
          const res = await fetch('/api/logout', { credentials: 'same-origin' });
          await res.text().catch(() => {});
        } catch { /* ignore */ }
        clearLocalSession();
        await refreshSession();
        await router.push('/');
      }

      watch(() => route.fullPath, refreshSession);
      onMounted(refreshSession);

      return { canonical, isProtected, sessionLabel, logout, mode: MODE, hardened: HARDENED };
    },
    template: `
      <div class="app-shell">
        <header class="site-head">
          <router-link to="/" class="brand" aria-label="MIRAGE 大厅">
            <span class="brand-mark" aria-hidden="true">🎭</span>
            <span class="brand-word">MIRAGE<small>蜃楼剧场</small></span>
          </router-link>
          <nav class="doors-nav" aria-label="节目单">
            <router-link to="/vault">金库</router-link>
            <router-link to="/admin">后台</router-link>
            <router-link to="/login">入场</router-link>
          </nav>
          <div class="house-status">
            <span class="mode-badge" :class="mode">{{ mode }}</span>
            <span class="audience">{{ sessionLabel }}</span>
            <button class="logout" type="button" @click="logout">退场</button>
          </div>
        </header>
        <main class="stage" :data-mirage-route="canonical" :data-mirage-protected="isProtected ? 'true' : 'false'">
          <router-view />
        </main>
        <footer class="site-foot">
          <span>MIRAGE Theatre · a lab for authorized route-guard testing</span>
          <span class="mono">mode: {{ mode }}</span>
        </footer>
      </div>
    `,
  };

  createApp(App).use(router).mount('#app');
})();
