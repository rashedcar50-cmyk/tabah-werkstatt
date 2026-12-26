// One sign-in per tab (owner 26.12.2026 00:40). The real page with the real sign-in library; the auth server, the
// sign-in function and the tables are answered by this test. Two synthetic people, several tabs of one browser.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const root = path.join(__dirname, '../..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const cloud = new URL(/SUPABASE_URL = "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'supabase-config.js'), 'utf8'))[1]).host;
const oldKey = 'sb-' + cloud.split('.')[0] + '-auth-token';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium' });
  try {
    // ---- the synthetic cloud ----
    const people = {
      'anna@example.org': { id: randomUUID(), company: 'de', role: 'developer', name: 'Eigene' },
      'ben@example.org': { id: randomUUID(), company: 'ws_test', role: 'manager', name: 'Testbetrieb' },
    };
    const byId = Object.fromEntries(Object.entries(people).map(([email, p]) => [p.id, { ...p, email }]));
    const live = new Map(); // refresh token -> { id, family }
    const dead = new Set(); // ended families
    const log = [];
    let life = 3600;
    const grant = (id, family = randomUUID()) => {
      const refresh = randomUUID(), now = Math.floor(Date.now() / 1000), p = byId[id];
      live.set(refresh, { id, family });
      const access = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: id, family, exp: now + life, iat: now, role: 'authenticated', email: p.email, jti: randomUUID() }) + '.x';
      return { access_token: access, token_type: 'bearer', expires_in: life, expires_at: now + life, refresh_token: refresh,
        user: { id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: {}, user_metadata: { workshops: { [p.company]: { name: p.name } } }, created_at: '2026-12-01T00:00:00Z' } };
    };
    const bearer = (req) => {
      try {
        const claims = JSON.parse(Buffer.from((req.headers().authorization || '').split('.')[1], 'base64url').toString());
        return claims.sub && !dead.has(claims.family) && claims.exp > Date.now() / 1000 ? claims : null;
      } catch { return null; }
    };
    const answer = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body),
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' } });
    const serve = (route) => {
      const req = route.request(), url = new URL(req.url());
      if (url.host === 'app.invalid') {
        const file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (!file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return route.abort();
        return route.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      }
      if (url.host !== cloud) return route.abort();
      if (req.method() === 'OPTIONS') return answer(route, 200, {});
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { /* not JSON */ }
      const at = url.pathname;
      if (at === '/functions/v1/pin-auth') return people[body.name] && body.pin === 'geheim' ? answer(route, 200, { email: body.name, password: 'long-' + body.name }) : answer(route, 400, { error: 'invalid' });
      if (at === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        if (!people[body.email] || body.password !== 'long-' + body.email) return answer(route, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        log.push('in ' + body.email);
        return answer(route, 200, grant(people[body.email].id));
      }
      if (at === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
        const had = live.get(body.refresh_token);
        // Used once: a token that was already exchanged ends the whole session, as the real server does after its grace time.
        if (!had || dead.has(had.family)) { if (had) dead.add(had.family); log.push('refused'); return answer(route, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token: Already Used', code: 'refresh_token_already_used' }); }
        live.set(body.refresh_token, null);
        log.push('refresh ' + byId[had.id].email);
        return answer(route, 200, grant(had.id, had.family));
      }
      if (at === '/auth/v1/user') { const c = bearer(req); return c ? answer(route, 200, grant(c.sub, c.family).user) : answer(route, 401, { code: 401, msg: 'invalid JWT' }); }
      if (at === '/auth/v1/logout') { const c = bearer(req); if (c) { dead.add(c.family); log.push('out ' + byId[c.sub].email); } return answer(route, 204, {}); }
      if (at === '/rest/v1/company_memberships') { const c = bearer(req); return answer(route, 200, c ? [{ company_id: byId[c.sub].company, role: byId[c.sub].role, active: true }] : []); }
      if (at.startsWith('/rest/v1/rpc/')) return answer(route, 200, null);
      if (at.startsWith('/rest/v1/')) return answer(route, 200, []);
      return answer(route, 200, {});
    };
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block' });
    await context.route('**/*', serve);
    const errors = [];
    const open = async () => {
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(20000);
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function' && (document.getElementById('loginBtn') || (typeof session !== 'undefined' && session?.company)));
      return page;
    };
    const me = (page) => page.evaluate(() => (typeof session !== 'undefined' && session ? session.user.email + ' ' + session.company?.id : 'login'));
    // Each step waits until the tab has written what it had to write. Two tabs that save in the same instant is an
    // older weakness of the local store (one of them stops saving until it is reloaded); it is not what this test is about.
    const calm = async (page) => { for (let quiet = 0; quiet < 3;) { quiet = await page.evaluate(() => !pendingWrites && !_saveTimer) ? quiet + 1 : 0; await page.waitForTimeout(300); } };
    const settled = async (page, want) => {
      await page.waitForFunction((want) => (typeof session !== 'undefined' && session?.company ? session.user.email + ' ' + session.company.id : (document.getElementById('loginBtn') ? 'login' : '')) === want, want);
      await calm(page);
    };
    const saving = (page) => page.evaluate(() => !storageFailed);
    const signIn = async (page, email) => { await page.fill('#lu', email); await page.fill('#lp', 'geheim'); await page.click('#loginBtn'); await settled(page, email + ' ' + people[email].company); };
    // The page draws itself again after its first sync: wait until the button is there, then press it.
    const leave = (page) => page.waitForFunction(() => { const b = document.getElementById('logout'); if (!b || !b.onclick) return false; b.click(); return true; });
    const token = (page) => page.evaluate(async () => (await supabaseClient.auth.getSession()).data.session?.access_token || '');
    const sub = (jwt) => jwt ? JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub : '';
    const A = 'anna@example.org', B = 'ben@example.org';

    // 1. Anna signs in. A new tab continues with her account, nobody types a password again.
    const one = await open();
    assert.equal(await me(one), 'login');
    await signIn(one, A);
    const two = await open();
    await settled(two, A + ' de');
    assert.equal(await token(one), await token(two), 'tabs of one person share the session');
    assert.equal(await one.evaluate((k) => localStorage.getItem(k), oldKey), null, 'nothing is kept in the old place');

    // 2. She signs out in the second tab: the same account is open elsewhere, so the page asks. Only this tab leaves.
    await leave(two);
    await two.click('#soHere');
    await settled(two, 'login');
    assert.ok(!log.some((l) => l.startsWith('out')), 'the session was not ended at the server');
    assert.equal(sub(await token(one)), people[A].id, 'the first tab is still Anna');
    assert.equal(await token(two), '', 'the second tab has no session');
    // 3. Ben signs in there. Each tab keeps its own person, also after a reload (a new version reloads by itself).
    await signIn(two, B);
    assert.equal(sub(await token(two)), people[B].id);
    assert.equal(sub(await token(one)), people[A].id, 'Anna\'s tab did not follow Ben');
    await one.reload();
    await one.waitForFunction(() => typeof globalThis.goPage === 'function');
    await settled(one, A + ' de');
    await two.reload();
    await two.waitForFunction(() => typeof globalThis.goPage === 'function');
    await settled(two, B + ' ws_test');
    assert.equal(sub(await token(one)), people[A].id);
    // The requests of each tab carry its own person.
    assert.deepEqual(await one.evaluate(async () => (await supabaseClient.from('company_memberships').select('company_id,role,active')).data), [{ company_id: 'de', role: 'developer', active: true }]);
    assert.deepEqual(await two.evaluate(async () => (await supabaseClient.from('company_memberships').select('company_id,role,active')).data), [{ company_id: 'ws_test', role: 'manager', active: true }]);
    // 3b. The data of the device is shared by the tabs, the personal settings are not: Ben's tab saves with his
    // language, Anna's tab takes the new row and keeps her language.
    assert.equal(await one.evaluate(async () => { db.settings.uiLang = 'ar'; db.settings.prefsOwner = session.authId; return await save(true); }), true);
    await two.waitForFunction(() => db.settings.uiLang === 'ar');
    assert.deepEqual([await saving(one), await saving(two)], [true, true], 'both tabs can save');
    await two.evaluate(async () => {
      db.settings.uiLang = 'de'; db.settings.theme = 'dark'; db.settings.prefsOwner = session.authId;
      db.customers.push({ id: 'c_tab', companyId: 'ws_test', name: 'Aus dem anderen Tab' });
      await save(true);
    });
    await one.waitForFunction(() => db.customers.some((c) => c.id === 'c_tab'));
    assert.deepEqual(await one.evaluate(() => [db.settings.uiLang, db.settings.theme, db.settings.prefsOwner === session.authId]), ['ar', 'light', true], 'language and theme of Anna stay in her tab');
    assert.equal(await two.evaluate(() => db.settings.uiLang), 'de');
    assert.deepEqual([await saving(one), await saving(two)], [true, true]);
    // 4. A tab opened now takes the account that signed in last.
    const three = await open();
    await settled(three, B + ' ws_test');
    // 5. The token runs out: one tab renews it, the other tabs of the same person use the new one. Nobody is signed out.
    const four = await open();   // a second tab of Ben
    await settled(four, B + ' ws_test');
    life = 3600;
    const before = await token(two);
    await two.evaluate(async () => { const { error } = await supabaseClient.auth.refreshSession(); if (error) throw error; });
    const fresh = await token(two);
    assert.notEqual(fresh, before);
    assert.equal(await token(three), fresh, 'the other tab of Ben reads the renewed session');
    assert.equal(await token(four), fresh);
    await three.evaluate(async () => { const { error } = await supabaseClient.auth.refreshSession(); if (error) throw error; });
    assert.equal(await token(two), await token(three), 'renewed in the other tab, shared again');
    assert.ok(!log.includes('refused'), 'no refresh token was used twice: ' + log.join(', '));
    assert.equal(sub(await token(one)), people[A].id, 'Anna is untouched by all of it');
    // 6. Ben signs out everywhere: his tabs have no session, Anna works on. A new tab shows the sign-in.
    await leave(three);
    await three.click('#soAll');
    await settled(three, 'login');
    assert.ok(log.includes('out ' + B));
    assert.equal(await token(two), '');
    assert.equal(await token(four), '');
    assert.equal(sub(await token(one)), people[A].id);
    const five = await open();
    assert.equal(await me(five), 'login', 'nobody signed in last: the sign-in page');
    // 7. Alone in her account, Anna signs out without a question.
    for (const p of [two, three, four, five]) await p.close();
    await leave(one);
    await settled(one, 'login');
    assert.equal(await one.locator('.ask-overlay').count(), 0);
    assert.ok(log.includes('out ' + A));
    assert.deepEqual(await one.evaluate(() => Object.keys(localStorage).filter((k) => /^tabahAuth/.test(k))), [], 'no session is left on the device');
    await one.close();

    // 8. A browser that was signed in with a version before this one stays signed in.
    const seed = await context.newPage();
    await seed.goto('https://app.invalid/impressum.html').catch(() => {});
    const kept = grant(people[A].id);
    await seed.evaluate(([k, v]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem(k, v); }, [oldKey, JSON.stringify(kept)]);
    await seed.close();
    const old = await open();
    await settled(old, A + ' de');
    assert.equal(await token(old), kept.access_token);
    await leave(old);
    await settled(old, 'login');
    assert.equal(await old.evaluate((k) => localStorage.getItem(k), oldKey), null, 'signing out also removes the old copy');
    assert.deepEqual(errors, []);
    console.log('One sign-in per tab: own person per tab, reload, new tab, shared renewal, only this tab, everywhere, old sign-in kept OK');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
