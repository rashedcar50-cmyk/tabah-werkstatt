// Playwright driver. Browser-only credentials. No provisioner, host paths or admin inputs.
const assert = require('node:assert/strict');

function inspect(page, phase, needles) {
  return page.evaluate(async ({ phase, needles }) => {
    const scan = (text) => {
      if (needles.some((n) => text.includes(n)) || /eyJ[\w-]+\.[\w-]+\./.test(text)) {
        throw Error('private data persisted');
      }
    };
    const active = phase !== 'logout';
    const current = (await globalThis.supabaseClient.auth.getSession()).data.session;
    if (!!current !== active) throw Error('session phase');
    let sessions = 0;
    for (const storage of [localStorage, sessionStorage]) {
      for (const k of Object.keys(storage)) {
        const value = storage.getItem(k);
        if (active && storage === localStorage && k === 'sb-127-auth-token') {
          if (JSON.stringify(current) !== value) throw Error('unexpected auth record');
          sessions++;
        } else scan(k + value);
      }
    }
    if (sessions !== Number(active)) throw Error('auth record count');
    for (const { name } of await indexedDB.databases()) {
      scan(name);
      const db = await new Promise((ok, no) => {
        const r = indexedDB.open(name);
        r.onblocked = r.onerror = () => no(Error('IDB open'));
        r.onsuccess = () => ok(r.result);
      });
      try {
        for (const store of db.objectStoreNames) {
          scan(store);
          await new Promise((ok, no) => {
            const tx = db.transaction(store);
            tx.onabort = tx.onerror = () => no(Error('IDB read'));
            tx.oncomplete = ok;
            const r = tx.objectStore(store).openCursor();
            r.onsuccess = () => {
              if (!r.result) return;
              try {
                scan(JSON.stringify([r.result.key, r.result.value]));
                r.result.continue();
              } catch {
                no(Error('IDB contents'));
              }
            };
          });
        }
      } finally {
        db.close();
      }
    }
    let entries = 0;
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) {
        const u = new URL(req.url);
        if (
          u.origin !== location.origin || /\/(auth|rest|functions|storage)\/v1\//.test(u.pathname) ||
          req.headers.has('authorization') || req.headers.has('apikey')
        ) throw Error('cached API');
        const res = await cache.match(req);
        if (!res?.ok) throw Error('cache read');
        scan(req.url);
        if (u.pathname === '/supabase-config.js') {
          if ((await res.text()) !== globalThis.__expectedConfig) throw Error('config drift');
        } else scan(await res.text());
        entries++;
      }
    }
    if (!entries || !navigator.serviceWorker.controller) throw Error('no controlled cache');
  }, { phase, needles });
}

async function lifecycle(browser, lang, width, { app, api, credentials, config }) {
  for (const u of [app, api]) assert.match(u, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.notEqual(app, api);
  assert.deepEqual(Object.keys(credentials).sort(), ['anon', 'login', 'password']);
  assert.match(credentials.login, /^[a-z0-9-]+@wai[.]invalid$/);
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'allow' });
  let invalid = false, grant = false;
  const sent = [], phases = [];
  ctx.on('request', (r) => {
    const u = new URL(r.url());
    if (!['data:', 'blob:'].includes(u.protocol) && ![app, api].includes(u.origin)) invalid = true;
    if (u.origin === app && (r.headers().authorization || r.headers().apikey)) invalid = true;
    if (u.origin === api && u.pathname === '/functions/v1/werkstatt-ai' && r.method() === 'POST') {
      const body = r.postDataJSON();
      if (body.message) sent.push(body.company_id);
    }
  });
  ctx.on('response', (r) => {
    if (r.url().startsWith(api + '/auth/v1/token?') && r.status() === 200) grant = true;
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  const ask = lang === 'de' ? 'Termin bitte' : 'أريد موعد';
  const answer = lang === 'de' ? 'Mustertext' : 'نص تجريبي';
  const needles = [credentials.password, ask, answer];
  page.on('pageerror', () => {
    invalid = true;
  });
  try {
    await page.goto(app);
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(({ api, anon, config }) => {
      if (globalThis.SUPABASE_URL !== api || globalThis.SUPABASE_KEY !== anon) throw Error('config');
      globalThis.__expectedConfig = config;
      globalThis.db.settings.lastCompanyId = 'wai-a';
      globalThis.WP.features.werkstattAI = true;
    }, { api, anon: credentials.anon, config });
    await page.selectOption('#loginLang', lang);
    await page.fill('#lu', credentials.login);
    await page.fill('#lp', credentials.password);
    await page.click('#loginBtn');
    let previous;
    for (const tenant of ['wai-a', 'wai-b']) {
      if (previous) {
        if (!await page.locator('#company').isVisible()) await page.click('#moreBtn');
        await page.selectOption('#company', tenant);
        await page.waitForFunction((el) => !el.isConnected, previous);
      }
      await page.waitForFunction(
        (cid) =>
          globalThis.WP._cid === cid && document.querySelector('#company')?.value === cid &&
          document.querySelector('[data-page="dashboard"].active') && globalThis.roleCan('werkstattai'),
        tenant,
      );
      await page.waitForLoadState('networkidle');
      assert.ok(
        grant && await page.evaluate((cid) =>
          globalThis.WP._cid === cid && globalThis.roleCan('werkstattai') &&
          document.querySelector('#company')?.value === cid, tenant),
      );
      await page.evaluate(() => globalThis.goPage('werkstattai'));
      await page.waitForSelector('.wai textarea');
      previous = await page.$('.wai');
      assert.equal(await previous.getAttribute('dir'), lang === 'ar' ? 'rtl' : 'ltr');
      await page.fill('.wai textarea', ask);
      await page.locator('.wai button').first().click();
      await page.waitForFunction((a) => document.querySelector('.wai output')?.textContent.includes(a), answer);
      phases.push(tenant);
      assert.deepEqual(sent, phases);
      assert.match(await page.locator('.wai small').nth(1).textContent(), /\d+ \/ \d+/);
      await inspect(page, tenant, needles);
    }
    if (width === 360) await page.click('#menu');
    await page.click('.side-logout');
    await page.waitForSelector('#lu');
    await page.waitForFunction((el) => !el.isConnected, previous);
    await inspect(page, 'logout', needles);
    assert.ok(!invalid);
    return [...phases, 'logout'];
  } finally {
    await ctx.close();
  }
}
module.exports = { lifecycle };
