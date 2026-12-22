import test from 'node:test';
import assert from 'node:assert/strict';
import { startDemoServer } from '../demo/server.mjs';

function sidFrom(res) {
  const raw = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie().join(';')
    : (res.headers.get('set-cookie') || '');
  const match = raw.match(/mirage_sid=([^;]+)/);
  return match ? match[1] : null;
}

async function login(base, role) {
  const res = await fetch(`${base}/api/login?role=${role}`);
  const sid = sidFrom(res);
  assert.ok(sid, 'login should set a session cookie');
  return sid;
}

test('vulnerable demo intentionally leaves the admin and omega APIs open', async () => {
  const demo = await startDemoServer({ mode: 'vulnerable', port: 0 });
  const base = demo.url;
  try {
    assert.equal((await fetch(`${base}/api/session`)).status, 401);

    const admin = await fetch(`${base}/api/admin`);
    assert.equal(admin.status, 200);
    assert.match(await admin.text(), /MIRAGE_ADMIN/);

    const omega = await fetch(`${base}/api/omega`);
    assert.equal(omega.status, 200);
    assert.match(await omega.text(), /MIRAGE_OMEGA/);

    assert.equal((await fetch(`${base}/api/vault`)).status, 401);
    assert.equal((await fetch(`${base}/api/dream`)).status, 401);

    const sid = await login(base, 'admin');
    const vault = await fetch(`${base}/api/vault`, { headers: { Cookie: `mirage_sid=${sid}` } });
    assert.equal(vault.status, 200);
    assert.match(await vault.text(), /MIRAGE_VAULT/);
  } finally {
    await demo.close();
  }
});

test('hardened demo enforces server sessions and roles', async () => {
  const demo = await startDemoServer({ mode: 'hardened', port: 0 });
  const base = demo.url;
  try {
    assert.equal((await fetch(`${base}/api/admin`)).status, 401);
    assert.equal((await fetch(`${base}/api/omega`)).status, 401);
    assert.equal((await fetch(`${base}/api/vault`)).status, 401);
    assert.equal((await fetch(`${base}/api/dream`)).status, 401);

    const adminSid = await login(base, 'admin');
    const adminHeaders = { Cookie: `mirage_sid=${adminSid}` };
    const session = await fetch(`${base}/api/session`, { headers: adminHeaders });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).role, 'admin');
    assert.equal((await fetch(`${base}/api/admin`, { headers: adminHeaders })).status, 200);
    assert.equal((await fetch(`${base}/api/vault`, { headers: adminHeaders })).status, 200);
    assert.equal((await fetch(`${base}/api/omega`, { headers: adminHeaders })).status, 200);
    assert.equal((await fetch(`${base}/api/dream`, { headers: adminHeaders })).status, 200);

    const guestSid = await login(base, 'guest');
    const guestHeaders = { Cookie: `mirage_sid=${guestSid}` };
    assert.equal((await fetch(`${base}/api/admin`, { headers: guestHeaders })).status, 403);
    assert.equal((await fetch(`${base}/api/vault`, { headers: guestHeaders })).status, 403);
    assert.equal((await fetch(`${base}/api/omega`, { headers: guestHeaders })).status, 200);
    assert.equal((await fetch(`${base}/api/dream`, { headers: guestHeaders })).status, 200);
  } finally {
    await demo.close();
  }
});

test('the SPA shell is served for deep links and carries the mode', async () => {
  for (const mode of ['vulnerable', 'hardened']) {
    const demo = await startDemoServer({ mode, port: 0 });
    try {
      const res = await fetch(`${demo.url}/Admin`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /<div id="app">/);
      assert.match(html, /window\.__MIRAGE_DEMO__ = \{"mode":"(?:vulnerable|hardened)"\}/);
      assert.match(html, new RegExp(`"mode":"${mode}"`));
    } finally {
      await demo.close();
    }
  }
});
