// Local rehearsal only. Real PWA and vendored client, synthetic loopback services.
const { chromium } = require('playwright-core');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { lifecycle } = require('./pwa.cjs');
const assert = require('node:assert/strict');

async function serve(handler) {
  const s = createServer(handler);
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return s;
}
const origin = (s) => 'http://127.0.0.1:' + s.address().port;
(async () => {
  assert.notEqual(process.getuid(), 0);
  const credentials = { anon: 'synthetic-anon', login: 'test@wai.invalid', password: randomUUID() };
  const user = {
    id: randomUUID(),
    email: credentials.login,
    user_metadata: {},
    app_metadata: {},
    aud: 'authenticated',
  };
  const root = __dirname + '/../../../';
  const sw = readFileSync(root + 'sw.js', 'utf8');
  const paths = new Set(
    [...sw.split('const PRECACHE=[')[1].split('];')[0].matchAll(/'\.\/([^']+)'/g)].map((m) =>
      '/' + m[1].split('?')[0]
    ),
  );
  paths.add('/sw.js');
  const web = await serve((q, r) => {
    const path = new URL(q.url, app).pathname.replace(/^\/$/, '/index.html');
    if (!paths.has(path)) return r.writeHead(404).end();
    const mime = {
      js: 'text/javascript',
      html: 'text/html',
      css: 'text/css',
      json: 'application/json',
      svg: 'image/svg+xml',
    };
    r.setHeader('content-type', mime[path.split('.').pop()] || 'application/octet-stream');
    if (path === '/supabase-config.js') return r.end(config);
    if (path === '/index.html') {
      r.setHeader(
        'content-security-policy',
        "connect-src 'self' " + api +
          "; script-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self'",
      );
      return r.end(
        readFileSync(root + 'index.html', 'utf8').replace(/<link rel="(?:preconnect|dns-prefetch)"[^>]*>/g, ''),
      );
    }
    r.end(readFileSync(root + path));
  });
  const app = origin(web);
  const gateway = await serve(async (q, r) => {
    if (q.headers.origin !== app) return r.writeHead(403).end();
    r.setHeader('access-control-allow-origin', app);
    r.setHeader(
      'access-control-allow-headers',
      'authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, x-supabase-api-version',
    );
    r.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    if (q.method === 'OPTIONS') return r.writeHead(204).end();
    const path = new URL(q.url, api).pathname;
    const send = (data, status = 200) =>
      r.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (path === '/functions/v1/pin-auth') return send({}, 404);
    if (path === '/auth/v1/token') {
      let raw = '';
      for await (const chunk of q) raw += chunk;
      const b = JSON.parse(raw);
      if (b.email !== credentials.login || b.password !== credentials.password) return send({}, 401);
      return send({
        access_token: token,
        refresh_token: randomUUID(),
        expires_in: 3600,
        token_type: 'bearer',
        user,
      });
    }
    if (q.headers.authorization !== 'Bearer ' + token) return send({}, 401);
    if (path === '/auth/v1/user') return send(user);
    if (path === '/auth/v1/logout') return r.writeHead(204).end();
    if (path === '/rest/v1/company_memberships') {
      return send(['wai-a', 'wai-b'].map((company_id) => ({ company_id, role: 'manager', active: true })));
    }
    if (path.startsWith('/rest/v1/')) return send([]);
    if (path === '/functions/v1/werkstatt-ai') {
      let raw = '';
      for await (const chunk of q) raw += chunk;
      const b = JSON.parse(raw);
      return send({
        mode: 'mock',
        request_id: b.request_id,
        quota: { used: 1, limit: 10, percent: 10 },
        answer: b.lang === 'ar' ? 'نص تجريبي' : 'Mustertext',
      });
    }
    send({}, 404);
  });
  const api = origin(gateway);
  const config = 'window.SUPABASE_URL=' + JSON.stringify(api) + ';window.SUPABASE_KEY=' +
    JSON.stringify(credentials.anon) + ';';
  const token = (await import('../stage-a/jwt.mjs')).sign(randomUUID(), {
    sub: user.id,
    role: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' },
    args: [
      '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--proxy-server=http://127.0.0.1:1',
      '--proxy-bypass-list=127.0.0.1',
    ],
  });
  try {
    for (const [lang, width] of [['de', 1200], ['ar', 360]]) {
      const phases = await lifecycle(browser, lang, width, { app, api, credentials, config });
      assert.deepEqual(phases, ['wai-a', 'wai-b', 'logout']);
      console.log('PASS local PWA with synthetic API', lang, width);
    }
  } finally {
    await browser.close();
    gateway.close();
    web.close();
  }
})().catch((e) => {
  console.error('PWA rehearsal failed', e.name, e.stack?.split('\n').find((l) => l.includes('pwa.cjs:')));
  process.exit(1);
});
