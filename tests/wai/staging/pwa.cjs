// P1-8 PWA end-to-end, inside the network-none stack namespace as the unprivileged test user.
// Real index.html via the local gateway, real login form (#lu/#lp/#loginBtn), real vendored Supabase client, real
// GoTrue, production Edge entrypoint (DENO-PROXY). The only test intervention is switching the default-off feature
// flag on in the page (WP.features.werkstattAI). Service workers are allowed so their caching is exercised.
// Fails on: any request not to http://localhost:54321, wrong served config, tenant leakage after a switch, a page
// that survives logout, or AI message/answer text left in localStorage, sessionStorage, IndexedDB or Cache Storage.
const { createRequire } = require('node:module');
const { readFileSync, readdirSync, readlinkSync } = require('node:fs');
const req = createRequire(`${process.env.WAI_TOOLS}/package.json`);
const { chromium } = req('playwright-core');
const SCR = process.env.WAI_SCRATCH;
const PW = readFileSync(`${SCR}/secrets/userpw`, 'utf8').trim();
const ANON = readFileSync(`${SCR}/secrets/anon`, 'utf8').trim();
const GW = 'http://localhost:54321';

function browserIsolation() {
  const me = process.getuid(), ns = readlinkSync('/proc/self/ns/net');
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
    if (readlinkSync(`/proc/${pid}/ns/net`) !== ns) throw new Error(`browser pid ${pid} in another network namespace`);
    if (readFileSync(`/proc/${pid}/cgroup`, 'utf8').trim().split('/')[1] !== cg) throw new Error(`browser pid ${pid} outside ${cg}`);
    n++;
  }
  if (n < 1) throw new Error('no browser process found');
  return `${n} browser processes in ${ns}, cgroup ${cg}`;
}

function leftovers(page, needles) {
  return page.evaluate(async (needles) => {
    const found = [];
    const scan = (where, text) => needles.forEach((n) => text.includes(n) && found.push(`${where}:${n}`));
    for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) scan('storage', s.key(i) + '=' + s.getItem(s.key(i)));
    for (const { name } of (await indexedDB.databases?.()) ?? []) {
      const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = no; });
      for (const store of db.objectStoreNames) {
        const all = await new Promise((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
        scan(`idb:${name}/${store}`, JSON.stringify(all));
      }
      db.close();
    }
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const r of await cache.keys()) {
        if (r.url.includes('/functions/v1/')) found.push(`cache:${r.url}`);
        const res = await cache.match(r);
        if ((res.headers.get('content-type') || '').match(/json|text/)) scan(`cache:${r.url}`, await res.text());
      }
    }
    return found;
  }, needles);
}

async function run(browser, { user, lang, width, ask, want, switchTo }) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  const foreign = [], errors = [], aiBodies = [];
  let tokenOk = false;
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol !== 'data:' && u.protocol !== 'blob:' && u.origin !== GW) foreign.push(u.origin);
    if (u.pathname === '/functions/v1/werkstatt-ai' && r.method() === 'POST') aiBodies.push(r.postDataJSON());
  });
  page.on('response', (r) => { if (r.url().startsWith(`${GW}/auth/v1/token`) && r.status() === 200) tokenOk = true; });
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(20000);
  try {
    await page.goto(`${GW}/`);
    const cfg = await page.evaluate(() => [globalThis.SUPABASE_URL, globalThis.SUPABASE_KEY]);
    if (cfg[0] !== GW || cfg[1] !== ANON) throw new Error('served Supabase config is not the local gateway');
    await page.fill('#lu', `${user}@wai.invalid`);
    await page.fill('#lp', `${PW}-${user}`);
    await page.click('#loginBtn');
    await page.waitForFunction(() => typeof session !== 'undefined' && session && session.company && session.company.id === 'wai-a');
    if (!tokenOk) throw new Error('no successful GoTrue password grant observed');
    const isolation = browserIsolation();
    const openAi = async () => {
      await page.evaluate((l) => { db.settings.uiLang = l; WP.features.werkstattAI = true; }, lang);
      await page.waitForFunction(() => roleCan('werkstattai') === true);
      await page.evaluate(() => goPage('werkstattai'));
      await page.waitForSelector('.wai textarea');
      if ((await page.locator('.wai').getAttribute('dir')) !== (lang === 'ar' ? 'rtl' : 'ltr')) throw new Error('direction');
    };
    const askAi = async (company) => {
      const before = aiBodies.length;
      await page.fill('.wai textarea', ask);
      await page.locator('.wai button').first().click();
      await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.wai output')?.textContent || ''), want.source);
      const sent = aiBodies.slice(before).filter((b) => b.message);
      if (sent.length !== 1 || sent[0].company_id !== company) throw new Error(`AI request for ${sent.map((b) => b.company_id)} instead of ${company}`);
      if (!/\d+ \/ \d+/.test(await page.locator('.wai small').nth(1).textContent())) throw new Error('quota not shown');
    };
    await openAi();
    await askAi('wai-a');
    let switched = '';
    if (switchTo) {
      await page.selectOption('#company', switchTo);
      await page.waitForFunction((c) => session.company.id === c, switchTo);
      if ((await page.locator('.wai textarea').count()) !== 0) throw new Error('AI page survived the workshop switch');
      await openAi();
      await askAi(switchTo);
      switched = `, switched to ${switchTo} (page closed, next request scoped to ${switchTo})`;
    }
    await page.click('#logout');
    await page.waitForSelector('#lu');
    if ((await page.locator('.wai textarea').count()) !== 0) throw new Error('AI page survived logout');
    const left = await leftovers(page, [ask, want.source.replace(/\\/g, '')]);
    if (left.length) throw new Error(`AI text persisted: ${left.slice(0, 3).join(', ')}`);
    if (foreign.length) throw new Error(`requests outside the local gateway: ${[...new Set(foreign)].join(',')}`);
    if (errors.length) throw new Error(`page errors: ${errors.slice(0, 3).join(' | ')}`);
    console.log(`PASS pwa ${lang} ${width}px user ${user}: GoTrue login, local config, AI answer${switched}, logout cleared, no AI text in storage/IDB/caches, only ${GW}; ${isolation}`);
    return true;
  } catch (e) {
    console.log(`FAIL pwa ${lang} user ${user} · ${String(e.message).slice(0, 300)}`);
    return false;
  } finally {
    await ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.WAI_CHROME, args: ['--disable-background-networking', '--no-first-run'] });
  let ok = 0;
  try {
    ok += await run(browser, { user: 'a', lang: 'de', width: 1200, ask: 'Termin bitte', want: /Mustertext/ });
    ok += await run(browser, { user: 'd', lang: 'ar', width: 360, ask: 'أريد موعد', want: /نص تجريبي/, switchTo: 'wai-b' });
  } finally {
    await browser.close();
  }
  console.log(`suite pwa: ${ok} passed, ${2 - ok} failed`);
  process.exitCode = ok === 2 ? 0 : 1;
})().catch((e) => {
  console.log(`FAIL pwa · ${e.message}`);
  process.exitCode = 1;
});
