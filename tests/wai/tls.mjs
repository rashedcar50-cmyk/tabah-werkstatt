// P1-3-FIX-TLS handshake matrix against a disposable local PostgreSQL (see tls.sh). Synthetic CAs only.
import postgres from 'postgres';
import assert from 'node:assert/strict';
import { dbOptions } from '../../supabase/functions/werkstatt-ai/connect.mjs';

const work = Deno.env.get('WAI_TLS_WORK'), port = Deno.env.get('WAI_TLS_PORT'), pass = Deno.env.get('WAI_TLS_PASS');
assert.match(work, /^\/tmp\/wai-tls\.\w{8}$/);
const pem = (n) => Deno.readTextFileSync(`${work}/pki/${n}.crt`);
const good = pem('ca-good'), other = pem('ca-other');
const dbUrl = (host = 'localhost', query = '') => `postgres://wai_tls:${pass}@${host}:${port}/postgres${query}`;
const envOf = (o) => (k) => o[k];
const log = () => Deno.readTextFileSync(`${work}/log`);
const authorized = () => (log().match(/connection authorized: user=wai_tls.*SSL enabled/g) || []).length;

async function probe(options) {
  const sql = postgres(options);
  try {
    const [row] = await sql`select ssl, version from pg_stat_ssl where pid = pg_backend_pid()`;
    return { ok: true, ssl: row.ssl, version: row.version };
  } catch (e) {
    return { ok: false, error: String(e.code || e.message).slice(0, 80) };
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}
const opts = (ca, host) => {
  const o = dbOptions(envOf({ WAI_MOCK_DB_URL: dbUrl(host), WAI_MOCK_DB_CA: ca }));
  assert.ok(o, 'options built');
  return o;
};
async function admin(sqlText) {
  const out = await new Deno.Command('psql', {
    args: ['-h', work, '-p', port, '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', sqlText],
  }).output();
  assert.equal(out.code, 0, new TextDecoder().decode(out.stderr));
}
async function serverCert(name, ssl = 'on') {
  await admin(`alter system set ssl_cert_file='${work}/pki/${name}.crt'`);
  await admin(`alter system set ssl_key_file='${work}/pki/${name}.key'`);
  await admin(`alter system set ssl=${ssl}`);
  await admin('select pg_reload_conf()');
  await new Promise((r) => setTimeout(r, 300));
}
const results = {};

// 1. Configuration: anything that could select a weaker mode or another trust source is refused.
const base = { WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: good };
for (
  const [name, change] of [
    ['missing CA', { WAI_MOCK_DB_CA: undefined }],
    ['garbage CA', { WAI_MOCK_DB_CA: 'not a certificate' }],
    ['URL sslmode=disable', { WAI_MOCK_DB_URL: dbUrl('localhost', '?sslmode=disable') }],
    ['URL sslmode=require', { WAI_MOCK_DB_URL: dbUrl('localhost', '?sslmode=require') }],
    ['URL ssl=false', { WAI_MOCK_DB_URL: dbUrl('localhost', '?ssl=false') }],
    ['URL sslrootcert=system', { WAI_MOCK_DB_URL: dbUrl('localhost', '?sslrootcert=system') }],
    ['multi-host', { WAI_MOCK_DB_URL: `postgres://wai_tls:x@localhost,127.0.0.1:${port}/postgres` }],
    ['socket path host', { WAI_MOCK_DB_URL: `postgres://wai_tls:x@%2Ftmp:${port}/postgres` }],
    ['other scheme', { WAI_MOCK_DB_URL: `http://wai_tls:x@localhost:${port}/postgres` }],
    ['no database', { WAI_MOCK_DB_URL: `postgres://wai_tls:x@localhost:${port}` }],
    ['NODE_TLS_REJECT_UNAUTHORIZED=0', { NODE_TLS_REJECT_UNAUTHORIZED: '0' }],
    ['IPv4 literal', { WAI_MOCK_DB_URL: dbUrl('127.0.0.1') }],
    ['IPv6 literal', { WAI_MOCK_DB_URL: dbUrl('[::1]') }],
  ]
) {
  assert.equal(dbOptions(envOf({ ...base, ...change })), null, name);
}
const o = dbOptions(envOf(base));
assert.deepEqual(
  { ...o.ssl, ca: o.ssl.ca.length },
  { ca: 1, rejectUnauthorized: true, minVersion: 'TLSv1.2', servername: 'localhost' },
);
assert.equal(JSON.stringify(dbOptions(envOf({ ...base, WAI_MOCK_DB_CA: good.replace(/\n/g, '\\n') })).ssl.ca), JSON.stringify(o.ssl.ca));
results.config = 'refused 13 unsafe variants';

// 2. Handshake matrix with the actual driver.
let r = await probe(opts(good, 'localhost'));
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(r.ssl, true);
results.positive = r.version;
// Evidence for refusing IP hosts: the same driver/runtime accepts this certificate for an IP outside its SAN.
r = await probe({ ...opts(good, 'localhost'), host: '127.0.0.1', ssl: { ...opts(good, 'localhost').ssl, servername: undefined } });
results['raw driver, IP host outside SAN (why IPs are refused)'] = r.ok ? 'ACCEPTED by runtime' : 'refused';
for (const [name, options] of [['untrusted CA', opts(other, 'localhost')]]) {
  r = await probe(options);
  assert.equal(r.ok, false, name);
  results[name] = r.error;
}
// Environment that postgres.js or Node would otherwise honour.
Deno.env.set('PGSSLMODE', 'disable');
Deno.env.set('PGSSLROOTCERT', 'system');
Deno.env.set('NODE_TLS_REJECT_UNAUTHORIZED', '0');
r = await probe(opts(other, 'localhost'));
assert.equal(r.ok, false, 'process env cannot weaken explicit verification');
results['untrusted CA with PGSSLMODE=disable, NODE_TLS_REJECT_UNAUTHORIZED=0'] = r.error;
r = await probe(opts(good, 'localhost'));
assert.equal(r.ok && r.ssl, true, 'PGSSLMODE=disable ignored, still TLS');
for (const k of ['PGSSLMODE', 'PGSSLROOTCERT', 'NODE_TLS_REJECT_UNAUTHORIZED']) Deno.env.delete(k);
await serverCert('server-other-host');
r = await probe(opts(good, 'localhost'));
assert.equal(r.ok, false);
results['server cert for another host'] = r.error;
await serverCert('self');
r = await probe(opts(good, 'localhost'));
assert.equal(r.ok, false);
results['self-signed server cert'] = r.error;
await serverCert('server', 'off');
r = await probe(opts(good, 'localhost'));
assert.equal(r.ok, false);
results['server without TLS'] = r.error;
await serverCert('server');
r = await probe(opts(good, 'localhost'));
assert.equal(r.ok && r.ssl, true);

// 3. Actual entrypoint index.ts in a subprocess. Synthetic Auth stand-in on loopback.
const authAbort = new AbortController();
const auth = Deno.serve(
  { hostname: '127.0.0.1', port: 0, signal: authAbort.signal, onListen() {} },
  () => Response.json({ id: crypto.randomUUID() }),
);
async function entry(env) {
  const child = new Deno.Command('deno', {
    args: [
      'run', '--node-modules-dir=none', '--no-lock', '--allow-env', '--allow-read=.',
      '--allow-net=127.0.0.1,localhost,0.0.0.0:8000', 'supabase/functions/werkstatt-ai/index.ts',
    ],
    clearEnv: true,
    env: {
      PATH: Deno.env.get('PATH'), HOME: Deno.env.get('HOME'), DENO_DIR: Deno.env.get('DENO_DIR') ?? '',
      WAI_MODE: 'mock', SUPABASE_URL: `http://127.0.0.1:${auth.addr.port}`, SUPABASE_ANON_KEY: 'synthetic-anon',
      WAI_FINGERPRINT_KEY: 'f'.repeat(40), WAI_MOCK_MODEL: 'gpt-6-luna', ...env,
    },
    stdout: 'null',
    stderr: 'piped',
  }).spawn();
  try {
    let status, code;
    for (let i = 0; i < 200; i++) {
      try {
        const res = await fetch('http://127.0.0.1:8000/', {
          method: 'POST',
          headers: { authorization: 'Bearer synthetic', 'content-type': 'application/json' },
          body: JSON.stringify({ company_id: 'a', action: 'usage' }),
        });
        status = res.status;
        code = (await res.json()).code;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    return { status, code };
  } finally {
    child.kill();
    await child.status;
    await child.stderr.cancel();
  }
}
const before = authorized();
let e = await entry({ WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: good });
// The fixture DB has no Werkstatt schema: a reached database answers UNAVAILABLE, the log shows a TLS login.
assert.deepEqual(e, { status: 503, code: 'UNAVAILABLE' });
assert.ok(authorized() > before, 'index.ts logged in over TLS');
results['index.ts trusted'] = `${e.code}, TLS login logged`;
const mark = authorized();
e = await entry({ WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: other });
assert.deepEqual(e, { status: 503, code: 'UNAVAILABLE' });
assert.equal(authorized(), mark, 'no login with an untrusted server');
results['index.ts untrusted CA'] = 'no login';
await serverCert('server-other-host');
e = await entry({ WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: good });
assert.deepEqual(e, { status: 503, code: 'UNAVAILABLE' });
assert.equal(authorized(), mark, 'no login with a certificate for another host');
results['index.ts wrong host'] = 'no login';
await serverCert('server');
for (
  const [name, env] of [
    ['no CA', { WAI_MOCK_DB_URL: dbUrl() }],
    ['sslmode=disable', { WAI_MOCK_DB_URL: dbUrl('localhost', '?sslmode=disable'), WAI_MOCK_DB_CA: good }],
    ['IP host', { WAI_MOCK_DB_URL: dbUrl('127.0.0.1'), WAI_MOCK_DB_CA: good }],
    ['malformed database %zz', { WAI_MOCK_DB_URL: `postgres://wai_tls:${pass}@localhost:${port}/%zz`, WAI_MOCK_DB_CA: good }],
    ['malformed password %zz', { WAI_MOCK_DB_URL: `postgres://wai_tls:%zz@localhost:${port}/postgres`, WAI_MOCK_DB_CA: good }],
    ['malformed user %zz', { WAI_MOCK_DB_URL: `postgres://%zz:${pass}@localhost:${port}/postgres`, WAI_MOCK_DB_CA: good }],
    ['PEM-shaped garbage CA', { WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: '-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----' }],
    ['leaf certificate as CA', { WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: pem('server') }],
    ['NODE_TLS_REJECT_UNAUTHORIZED=0', { WAI_MOCK_DB_URL: dbUrl(), WAI_MOCK_DB_CA: good, NODE_TLS_REJECT_UNAUTHORIZED: '0' }],
  ]
) {
  e = await entry(env);
  assert.deepEqual(e, { status: 503, code: 'DISABLED' }, name);
  results[`index.ts ${name}`] = 'DISABLED';
}
assert.equal(authorized(), mark);
authAbort.abort();
await auth.finished;
console.log(JSON.stringify(results, null, 1));
console.log('TLS: verified peer and host required; untrusted, wrong host, self-signed, no TLS and env/URL downgrades refused OK');
