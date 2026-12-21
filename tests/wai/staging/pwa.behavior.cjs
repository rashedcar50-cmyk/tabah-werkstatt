// Behavioral regressions for the PWA persistence scanner (review counterexamples), with the real sw.js and Chromium.
// Local servers on 127.0.0.1 only; synthetic data. Needs playwright-core (WAI_TOOLS or NODE_PATH) and WAI_CHROME.
//  1. same-origin authenticated API GET cached by the service worker  -> scanner must report it
//  2. IndexedDB read error                                             -> scanner must fail closed
//  3. separate app/API origins (production layout): SW controls the page, caches app files (positive control),
//     nothing from the API origin, no credential header, no token, no marker in any store -> scanner clean
const http = require('node:http');
const { spawn } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const { extname, join, normalize, sep } = require('node:path');
const { createRequire } = require('node:module');
const { leftovers } = require('./pwa.cjs');

const REPO = normalize(join(__dirname, '../../..'));
const req = createRequire(process.env.WAI_TOOLS ? `${process.env.WAI_TOOLS}/package.json` : __filename);
const { chromium } = req('playwright-core');
const MARK = 'SyntheticMarker-7f3a';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c2lnbmF0dXJl';
const probe = JSON.stringify({ secret: MARK, token: TOKEN });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

function listen(handler, port) {
  return new Promise((ok) => { const s = http.createServer(handler).listen(port, '127.0.0.1', () => ok(s)); });
}
async function repoFile(res, path) {
  const file = normalize(join(REPO, path.endsWith('/') ? path + 'index.html' : path));
  if (!file.startsWith(REPO + sep)) return res.writeHead(404).end();
  try {
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
}

(async () => {
  const results = [];
  const check = (name, ok) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
  const APP1 = 'http://localhost:8091', APP3 = 'http://localhost:8092', API = 'http://localhost:54399';
  // Case 1 server: app and API on ONE origin (the review counterexample).
  const same = await listen((q, r) => {
    const u = new URL(q.url, APP1);
    if (u.pathname === '/supabase-config.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end(`window.SUPABASE_URL=${JSON.stringify(APP1)};window.SUPABASE_KEY='anon';`);
    if (u.pathname === '/rest/v1/probe') return r.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(probe);
    return repoFile(r, u.pathname);
  }, 8091);
  // Fake API origin with CORS for APP3 only.
  const api = await listen((q, r) => {
    const cors = { 'access-control-allow-origin': APP3, 'access-control-allow-headers': 'authorization, apikey, content-type', 'vary': 'Origin' };
    if (q.method === 'OPTIONS') return r.writeHead(204, cors).end();
    const u = new URL(q.url, API);
    if (u.pathname === '/auth/v1/health') return r.writeHead(200, { ...cors, 'content-type': 'application/json' }).end('{}');
    if (u.pathname === '/rest/v1/probe' && q.headers.authorization) return r.writeHead(200, { ...cors, 'content-type': 'application/json' }).end(probe);
    return r.writeHead(404, cors).end();
  }, 54399);
  // Case 3 app server: the real static.mjs, separate origin.
  const stat = spawn(process.execPath, [join(__dirname, 'static.mjs'), REPO], {
    env: { ...process.env, WAI_STATIC_API: API, WAI_STATIC_ANON: 'anon-synthetic', WAI_STATIC_PORT: '8092' }, stdio: 'ignore',
  });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ executablePath: process.env.WAI_CHROME });
  const controlled = async (page, url) => {
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true), null, { timeout: 30000 });
    await page.reload();
    return page.evaluate(() => !!navigator.serviceWorker.controller);
  };
  try {
    { // 1
      const ctx = await browser.newContext({ serviceWorkers: 'allow' });
      const page = await ctx.newPage();
      const ctl = await controlled(page, `${APP1}/`);
      await page.evaluate(() => fetch('/rest/v1/probe', { headers: { Authorization: 'Bearer synthetic' } }).then((r) => r.text()));
      await page.waitForTimeout(500);
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
      const s = await leftovers(page, APP1, [MARK]);
      check(`same-origin authenticated GET cached by the real SW is reported (controlled=${ctl}; ${s.findings.join(',')})`,
        ctl && s.findings.includes('cache:api-path') && s.findings.includes('cache:token') && s.findings.some((f) => f.startsWith('cache:needle')));
      await ctx.close();
    }
    { // 2
      const ctx = await browser.newContext({ serviceWorkers: 'block' });
      const page = await ctx.newPage();
      await page.goto(`${APP3}/manifest.json`);
      await page.evaluate(() => new Promise((ok) => {
        const r = indexedDB.open('wai-probe', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('s');
        r.onsuccess = () => { r.result.close(); ok(); };
      }));
      await page.evaluate(() => {
        IDBObjectStore.prototype.getAll = function () {
          const fake = {};
          setTimeout(() => fake.onerror && fake.onerror(new Event('error')), 0);
          return fake;
        };
      });
      let threw = false;
      try {
        await leftovers(page, APP3, [MARK]);
      } catch {
        threw = true;
      }
      check('IndexedDB read error fails the scan instead of returning empty', threw);
      await ctx.close();
    }
    { // 3
      const ctx = await browser.newContext({ serviceWorkers: 'allow' });
      const page = await ctx.newPage();
      const seen = new Set();
      ctx.on('request', (r) => seen.add(new URL(r.url()).origin));
      const ctl = await controlled(page, `${APP3}/`);
      const corsOk = await page.evaluate((a) => fetch(`${a}/rest/v1/probe`, { headers: { Authorization: 'Bearer synthetic' } }).then((r) => r.ok, () => false), API);
      await page.waitForTimeout(500);
      const s = await leftovers(page, APP3, [MARK]);
      check(`separate origins: SW controls (${ctl}), CORS ok (${corsOk}), ${s.appEntries} app cache entries, findings [${s.findings.join(',')}], origins ${[...seen].length}`,
        ctl && corsOk && s.appEntries > 0 && s.findings.length === 0 && [...seen].every((o) => o === APP3 || o === API));
      await ctx.close();
    }
  } finally {
    await browser.close();
    stat.kill();
    same.close();
    api.close();
  }
  const failed = results.filter((x) => !x).length;
  console.log(`pwa.behavior: ${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed || results.length !== 3 ? 1 : 0;
})().catch((e) => {
  console.log(`FAIL pwa.behavior · ${e.message}`);
  process.exitCode = 1;
});
