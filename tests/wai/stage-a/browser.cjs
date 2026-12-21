// Real worker, inert precache assets, synthetic API and session. No application or hosted config loaded.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

const worker = readFileSync(__dirname + '/../../../sw.js', 'utf8');
const paths = [...worker.split('const PRECACHE=[')[1].split('];')[0].matchAll(/'([^']+)'/g)].map(m => m[1]);
const cacheName = /const CACHE='([^']+)'/.exec(worker)[1];
const html = '<!doctype html><link rel="icon" href="data:,"><title>Stage A</title>';
const key = 'sb-127-auth-token';

async function listen(handler) {
  const s = createServer(handler);
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return s;
}
const origin = s => 'http://127.0.0.1:' + s.address().port;

// Closed synthetic schema. No exceptions for token-shaped values in arbitrary stores.
// One exact session in the expected app origin is allowed only while active.
async function scan({ app, assets, cacheName, html, key, session }) {
  const bad = new Set();
  if (location.origin !== app || !navigator.serviceWorker.controller) throw Error('uncontrolled origin');
  if (localStorage.length !== (session ? 1 : 0) || localStorage.getItem(key) !== session) bad.add('local');
  if (sessionStorage.length) bad.add('session');
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((ok, no) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => ok(r.result);
      r.onblocked = r.onerror = () => no(Error('IDB open failed'));
    });
    try {
      bad.add('unexpected IDB');
      for (const store of db.objectStoreNames) {
        await new Promise((ok, no) => {
          const tx = db.transaction(store);
          const r = tx.objectStore(store).count();
          r.onsuccess = () => { if (r.result) bad.add('IDB records'); };
          tx.oncomplete = ok;
          tx.onabort = tx.onerror = r.onerror = () => no(Error('IDB read failed'));
        });
      }
    } finally { db.close(); }
  }
  const expected = new Set(assets);
  for (const name of await caches.keys()) {
    if (name !== cacheName) bad.add('cache name');
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
      if (!expected.delete(req.url)) bad.add('cache URL');
      if (/\/(auth|rest|functions|storage)\/v1\//.test(new URL(req.url).pathname)) bad.add('API');
      if (req.headers.has('authorization') || req.headers.has('apikey')) bad.add('credential header');
      const res = await cache.match(req);
      if (!res || !res.ok || res.type !== 'basic') throw Error('unreadable cache response');
      if ((await res.text()) !== html) bad.add('cache payload');
    }
  }
  if (expected.size || assets.length < 2) throw Error('missing precache control');
  return [...bad];
}

async function probe(browser, credentials, token) {
  let preflight = 0, swRequests = 0, foreign = false;
  const server = await listen((req, res) => {
    res.setHeader('content-type', req.url === '/sw.js' ? 'text/javascript' : 'text/html');
    if (req.url === '/rest/v1/probe') return res.end('synthetic private data');
    res.end(req.url === '/sw.js' ? worker : html);
  });
  const app = origin(server);
  const gateway = await listen(async (req, res) => {
    if (req.headers.origin !== app || !['/rest/v1/probe', '/auth/v1/token'].includes(req.url)) return res.writeHead(403).end();
    res.setHeader('access-control-allow-origin', app);
    res.setHeader('access-control-allow-headers', 'authorization, apikey');
    res.setHeader('cache-control', 'no-store');
    if (req.method === 'OPTIONS') { preflight++; return res.writeHead(204).end(); }
    if (req.url === '/auth/v1/token' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const valid = req.headers.apikey === credentials.anon &&
        body === JSON.stringify([credentials.login, credentials.password]);
      return res.writeHead(valid ? 200 : 403).end(valid ? token : '');
    }
    const ok = req.headers.apikey === credentials.anon && req.headers.authorization === 'Bearer ' + token;
    res.writeHead(ok ? 200 : 403).end('synthetic response');
  });
  const api = origin(gateway);
  const ctx = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    ctx.on('request', r => {
      if (r.serviceWorker()) swRequests++;
      if (![app, api].includes(new URL(r.url()).origin)) foreign = true;
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(7500);
    await page.goto(app);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const assets = paths.map(p => new URL(p, app).href);
    const inspect = session => page.evaluate(scan, { app, assets, cacheName, html, key, session });
    const set = (k, v) => page.evaluate(([k, v]) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v), [k, v]);
    const issued = await page.evaluate(async ({api, anon, login, password}) => {
      const r = await fetch(api + '/auth/v1/token', {
        method: 'POST', headers: { apikey: anon }, body: JSON.stringify([login, password]),
      });
      return r.ok ? r.text() : null;
    }, { api, ...credentials });
    assert.ok(issued === token);
    let previous = null;
    for (const tenant of ['wai-a', 'wai-b']) {
      const session = JSON.stringify({ tenant, user: credentials.login, access_token: issued });
      await set(key, session);
      const ok = await page.evaluate(async ({ api, anon, token }) => {
        const r = await fetch(api + '/rest/v1/probe', { headers: { apikey: anon, Authorization: 'Bearer ' + token } });
        return r.ok && await r.text() === 'synthetic response';
      }, { api, anon: credentials.anon, token: issued });
      assert.ok(ok);
      assert.deepEqual(await inspect(session), []);
      for (const leak of [token, credentials.password, 'synthetic AI text', previous || 'wai-b']) {
        await set('unrelated', leak);
        assert.ok((await inspect(session)).includes('local'));
        await set('unrelated', null);
      }
      if (previous) {
        await set(key, previous);
        assert.ok((await inspect(session)).includes('local'));
        await set(key, session);
      }
      assert.deepEqual(await inspect(session), []);
      previous = session;
    }
    assert.ok((await inspect(null)).includes('local'));
    await set(key, null);
    await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [key, previous]);
    assert.deepEqual(await inspect(previous), ['local', 'session']);
    await page.evaluate(() => sessionStorage.clear());
    await page.evaluate(t => sessionStorage.setItem('opaque', t), token);
    assert.ok((await inspect(null)).includes('session'));
    await page.evaluate(() => sessionStorage.clear());
    assert.deepEqual(await inspect(null), []);
    assert.ok(preflight > 0 && swRequests > 0);
    console.log('PASS active, switch, logout, CORS, SW precache', assets.length);

    // Independent negative controls after the clean lifecycle.
    await page.evaluate(() => fetch('/rest/v1/probe', { headers: { Authorization: 'Bearer synthetic' } }).then(r => r.text()));
    await page.waitForFunction(async () => !!await caches.match('/rest/v1/probe'));
    const findings = await inspect(null);
    for (const category of ['API', 'credential header', 'cache payload']) assert.ok(findings.includes(category));
    await page.evaluate(t => new Promise((ok, no) => {
      const r = indexedDB.open('probe');
      r.onupgradeneeded = () => r.result.createObjectStore('records');
      r.onerror = no;
      r.onsuccess = () => {
        const tx = r.result.transaction('records', 'readwrite');
        tx.objectStore('records').put(t, 'opaque');
        tx.oncomplete = () => { r.result.close(); ok(); };
        tx.onabort = no;
      };
    }), token);
    assert.ok((await inspect(null)).includes('IDB records'));
    await page.evaluate(() => {
      IDBObjectStore.prototype.count = function () {
        const r = {};
        queueMicrotask(() => r.onerror());
        return r;
      };
    });
    await assert.rejects(inspect(null), /IDB read failed/);
    assert.equal(foreign, false);
    console.log('PASS cached authenticated API GET, arbitrary JWT keys, IDB record and read failure detected');
  } finally {
    await ctx.close();
    server.close();
    gateway.close();
  }
}

(async () => {
  assert.notEqual(process.getuid(), 0);
  const { dispatch } = await import('./fixtures.mjs');
  const { roleToken } = await import('./jwt.mjs');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' },
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--proxy-server=http://127.0.0.1:1', '--proxy-bypass-list=127.0.0.1'],
  });
  try {
    const signing = randomUUID();
    const input = { login: 'test@wai.invalid', password: randomUUID(), anon: roleToken(signing, 'anon') };
    await dispatch('browser', input, credentials => probe(browser, credentials, roleToken(signing, 'authenticated')));
  } finally { await browser.close(); }
})().catch(e => { console.error('Stage A browser failed', e.name, e.stack?.split('\n').find(l => l.includes('browser.cjs:'))); process.exitCode = 1; });
