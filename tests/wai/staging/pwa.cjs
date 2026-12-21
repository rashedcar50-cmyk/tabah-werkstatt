// P1-8/P1-10 PWA end-to-end, inside the network-none stack namespace as the sandboxed test identity.
// App origin (WAI_APP, http://localhost:8080) and API origin (WAI_API, Kong http://localhost:54321) are separate, as in
// production. Real index.html, real login form, real vendored Supabase client, real GoTrue/PostgREST via CORS, Edge
// entrypoint (DENO-PROXY). The only intervention is switching the default-off flag WP.features.werkstattAI on.
// Every request of the browser context (pages AND the service worker) must target the app or API origin. The service
// worker must control the page and populate its cache (positive control); nothing from the API origin, no credential
// header, no token and no AI text may end up in Cache Storage, Web Storage or IndexedDB after switch and logout.
// Output is redacted: categories and counts only, never stored content, tokens or full URLs.
const { createRequire } = require('node:module');
const { readFileSync, readdirSync, readlinkSync } = require('node:fs');

// Browser-side scan. Throws (fails closed) if any store cannot be enumerated or read.
async function scanStores({ appOrigin, needles }) {
  const found = new Set();
  const hit = (where, text) => needles.forEach((n, i) => text.includes(n) && found.add(`${where}:needle${i}`));
  for (const [name, s] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]]) {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (/auth-token/i.test(k)) found.add(`${name}:auth-token-key`);
      hit(name, `${k}=${s.getItem(k)}`);
    }
  }
  if (typeof indexedDB.databases !== 'function') throw new Error('indexedDB.databases unavailable');
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((ok, no) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(new Error('idb open failed'));
      r.onblocked = () => no(new Error('idb open blocked'));
    });
    try {
      for (const store of db.objectStoreNames) {
        const all = await new Promise((ok, no) => {
          const r = db.transaction(store).objectStore(store).getAll();
          r.onsuccess = () => ok(r.result);
          r.onerror = () => no(new Error('idb read failed'));
        });
        hit('indexedDB', JSON.stringify(all));
      }
    } finally {
      db.close();
    }
  }
  let appEntries = 0;
  for (const key of await caches.keys()) {
    const cache = await caches.open(key);
    for (const req of await cache.keys()) {
      const u = new URL(req.url);
      if (u.origin !== appOrigin) found.add('cache:foreign-origin');
      else appEntries++;
      if (/\/(rest|auth|storage|functions)\/v1\//.test(u.pathname)) found.add('cache:api-path');
      if (req.headers.has('authorization') || req.headers.has('apikey')) found.add('cache:credential-header');
      const res = await cache.match(req);
      if (!res) throw new Error('cache entry unreadable');
      if (/json|text|javascript/.test(res.headers.get('content-type') || '')) {
        const text = await res.text();
        if (/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./.test(text) && !/\/supabase-config\.js$/.test(u.pathname)) found.add('cache:token');
        hit('cache', text);
      }
    }
  }
  return { findings: [...found].sort(), appEntries };
}
function leftovers(page, appOrigin, needles) {
  return page.evaluate(scanStores, { appOrigin, needles });
}

function browserIsolation() {
  const me = process.getuid(), ns = readlinkSync('/proc/self/ns/net'), mnt = readlinkSync('/proc/self/ns/mnt');
  const cg = readFileSync('/proc/self/cgroup', 'utf8').trim().split('/')[1];
  let n = 0;
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    let comm, uid;
    try {
      comm = readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
      uid = Number(/^Uid:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1]);
    } catch {
      continue;
    }
    if (uid !== me || !/chrom/i.test(comm)) continue;
    if (readlinkSync(`/proc/${pid}/ns/net`) !== ns) throw new Error('browser process in another network namespace');
    if (readlinkSync(`/proc/${pid}/ns/mnt`) !== mnt) throw new Error('browser process in another mount namespace');
    if (readFileSync(`/proc/${pid}/cgroup`, 'utf8').trim().split('/')[1] !== cg) throw new Error('browser process outside the slice');
    n++;
  }
  if (n < 1) throw new Error('no browser process found');
  return `${n} browser processes share the sandbox network/mount namespaces and ${cg}`;
}

async function clickVisible(page, selector, opener) {
  const el = page.locator(selector).first();
  if (!(await el.isVisible())) {
    await page.locator(opener).click();
    await el.waitFor({ state: 'visible' });
  }
  await el.click();
}

async function run(browser, o, env) {
  const { APP, API, ANON, PW } = env;
  const ctx = await browser.newContext({ viewport: { width: o.width, height: 800 }, serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  const foreign = new Set(), errors = [], aiBodies = [];
  let tokenOk = false, credentialToApp = false;
  ctx.on('request', (r) => { // pages and service worker
    const u = new URL(r.url());
    if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== APP && u.origin !== API) foreign.add(u.origin);
    if (u.origin === APP && (r.headers().authorization || r.headers().apikey)) credentialToApp = true;
    if (u.origin === API && u.pathname === '/functions/v1/werkstatt-ai' && r.method() === 'POST') aiBodies.push(r.postDataJSON());
  });
  ctx.on('response', (r) => { if (r.url().startsWith(`${API}/auth/v1/token`) && r.status() === 200) tokenOk = true; });
  page.on('pageerror', () => errors.push('pageerror'));
  page.setDefaultTimeout(20000);
  const renders = () => page.evaluate(() => globalThis.__waiRenders || 0);
  const settle = async (before, company) => {
    await page.waitForFunction(([b, c]) => (globalThis.__waiRenders || 0) > b && typeof session !== 'undefined' && session &&
      session.company && session.company.id === c && !document.querySelector('#lu'), [before, company]);
    await page.waitForTimeout(300);
    if ((await page.evaluate(() => session.company.id)) !== company) throw new Error('tenant changed after redraw');
  };
  try {
    await page.goto(`${APP}/`);
    await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) throw new Error('service worker does not control the page');
    const cfg = await page.evaluate(() => [globalThis.SUPABASE_URL, globalThis.SUPABASE_KEY]);
    if (cfg[0] !== API || cfg[1] !== ANON) throw new Error('served Supabase config is not the local API origin');
    if (!(await page.evaluate((api) => fetch(`${api}/auth/v1/health`).then((r) => r.ok, () => false), API))) throw new Error('CORS from app to API origin failed');
    await page.evaluate(() => {
      db.settings.lastCompanyId = 'wai-a';
      save();
      WP.hook('afterRender', () => { globalThis.__waiRenders = (globalThis.__waiRenders || 0) + 1; });
    });
    const r0 = await renders();
    await page.fill('#lu', `${o.user}@wai.invalid`);
    await page.fill('#lp', `${PW}-${o.user}`);
    await page.click('#loginBtn');
    await settle(r0, 'wai-a');
    if (!tokenOk) throw new Error('no successful GoTrue password grant observed');
    const isolation = browserIsolation();
    const openAi = async () => {
      await page.evaluate((l) => { db.settings.uiLang = l; WP.features.werkstattAI = true; }, o.lang);
      await page.waitForFunction(() => roleCan('werkstattai') === true);
      await page.evaluate(() => goPage('werkstattai'));
      await page.waitForSelector('.wai textarea');
      if ((await page.locator('.wai').getAttribute('dir')) !== (o.lang === 'ar' ? 'rtl' : 'ltr')) throw new Error('direction');
      return page.$('.wai');
    };
    const askAi = async (company) => {
      const before = aiBodies.length;
      await page.fill('.wai textarea', o.ask);
      await page.locator('.wai button').first().click();
      await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.wai output')?.textContent || ''), o.want.source);
      const sent = aiBodies.slice(before).filter((b) => b.message);
      if (sent.length !== 1 || sent[0].company_id !== company) throw new Error('AI request not scoped to the active workshop');
      if (!/\d+ \/ \d+/.test(await page.locator('.wai small').nth(1).textContent())) throw new Error('quota not shown');
    };
    let ai = await openAi();
    await askAi('wai-a');
    let switched = '';
    if (o.switchTo) {
      const r1 = await renders();
      if (!(await page.locator('#company').isVisible())) {
        await page.locator('#moreBtn').click();
        await page.locator('#company').waitFor({ state: 'visible' });
      }
      await page.selectOption('#company', o.switchTo);
      await settle(r1, o.switchTo);
      if (!(await ai.evaluate((e) => !e.isConnected))) throw new Error('AI view still attached after the workshop switch');
      ai = await openAi();
      await askAi(o.switchTo);
      switched = `, switch to ${o.switchTo} redrawn and AI view detached, next request scoped to it`;
    }
    await clickVisible(page, '.side-logout', '#menu');
    await page.waitForSelector('#lu', { state: 'visible' });
    if (!(await ai.evaluate((e) => !e.isConnected))) throw new Error('AI view still attached after logout');
    if (await page.evaluate(() => typeof session !== 'undefined' && !!session)) throw new Error('session survives logout');
    const scan = await leftovers(page, APP, [o.ask, o.want.source.replace(/\\/g, ''), `${PW}-${o.user}`]);
    if (scan.appEntries < 1) throw new Error('service worker cache positive control empty');
    if (scan.findings.length) throw new Error(`persisted after logout: ${scan.findings.join(', ')}`);
    if (foreign.size) throw new Error(`requests outside app/API origins: ${[...foreign].length} origin(s)`);
    if (credentialToApp) throw new Error('credentials sent to the app origin');
    if (errors.length) throw new Error(`${errors.length} page error(s)`);
    console.log(`PASS pwa ${o.lang} ${o.width}px user ${o.user}: SW controls page (${scan.appEntries} app cache entries), CORS app→API, GoTrue login, AI answer${switched}, visible logout detached view, no API/credential/AI data persisted; ${isolation}`);
    return true;
  } catch (e) {
    console.log(`FAIL pwa ${o.lang} user ${o.user} · ${String(e.message).replace(/https?:\/\/\S+/g, '[url]').slice(0, 200)}`);
    return false;
  } finally {
    await ctx.close();
  }
}

module.exports = { scanStores, leftovers };

if (require.main === module) {
  (async () => {
    const SCR = process.env.WAI_SCRATCH;
    const req = createRequire(`${process.env.WAI_TOOLS}/package.json`);
    const { chromium } = req('playwright-core');
    const env = {
      APP: process.env.WAI_APP, API: process.env.WAI_API,
      ANON: readFileSync(`${SCR}/secrets/anon`, 'utf8').trim(), PW: readFileSync(`${SCR}/secrets/userpw`, 'utf8').trim(),
    };
    const browser = await chromium.launch({ executablePath: process.env.WAI_CHROME, args: ['--disable-background-networking', '--no-first-run'] });
    let ok = 0;
    try {
      ok += await run(browser, { user: 'a', lang: 'de', width: 1200, ask: 'Termin bitte', want: /Mustertext/ }, env);
      ok += await run(browser, { user: 'd', lang: 'ar', width: 360, ask: 'أريد موعد', want: /نص تجريبي/, switchTo: 'wai-b' }, env);
    } finally {
      await browser.close();
    }
    console.log(`suite pwa: ${ok} passed, ${2 - ok} failed`);
    process.exitCode = ok === 2 ? 0 : 1;
  })().catch((e) => {
    console.log(`FAIL pwa · ${String(e.message).replace(/https?:\/\/\S+/g, '[url]').slice(0, 200)}`);
    process.exitCode = 1;
  });
}
