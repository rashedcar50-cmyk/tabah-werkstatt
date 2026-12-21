// P1-8 integration suite. Runs as the runner user INSIDE the network-none stack namespace (stack.sh in-ns).
// Real GoTrue, PostgREST, Storage, Kong, Supabase Postgres with migrations 0001-0025, production Edge entrypoint.
// Synthetic users and data only. Every step records PASS/FAIL; any FAIL exits 1. Secrets are never printed.
//   node suite.mjs main                 isolation, health, schema, auth, RLS, Edge, caps, idempotency, kill switches
//   node suite.mjs lifecycle            deterministic worker kill, coordinated with run.sh through marker files
// Edge results come from the production entrypoint under pinned Deno ("DENO-PROXY"), not the edge-runtime image.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { sign } from './jwt.mjs';

const SCR = process.env.WAI_SCRATCH, REPO = process.env.WAI_REPO, TOOLS = process.env.WAI_TOOLS;
if (!SCR || !REPO || !TOOLS) throw new Error('environment incomplete');
const require = createRequire(`${TOOLS}/package.json`);
const postgres = require('postgres');
const { dbOptions } = await import(`${REPO}/supabase/functions/werkstatt-ai/connect.mjs`);
const { ledger } = await import(`${REPO}/supabase/functions/werkstatt-ai/ledger.mjs`);
const sec = (n) => readFileSync(`${SCR}/secrets/${n}`, 'utf8').trim();
// API origin (Kong) and app origin (static PWA server) are separate, as in production.
const GW = process.env.WAI_API, ORIGIN = process.env.WAI_APP;
const OUT = process.env.WAI_OUT, SIGNALS = process.env.WAI_SIGNALS;
if (GW !== 'http://localhost:54321' || ORIGIN !== 'http://localhost:8080' || !OUT || !SIGNALS) throw new Error('origins/outputs not configured');
const JWT = sec('jwt'), ANON = sec('anon'), SERVICE = sec('service'), PW = sec('userpw');
const CA = readFileSync(`${SCR}/secrets/ca.crt`, 'utf8');
const admin = postgres({ host: 'localhost', port: 5432, database: 'postgres', user: 'supabase_admin', password: sec('pg'),
  ssl: { ca: [CA], rejectUnauthorized: true, servername: 'localhost' }, max: 4, onnotice: () => {}, prepare: false });
const edgeEnv = { WAI_MOCK_DB_URL: `postgres://wai_edge:${sec('edgepw')}@localhost:5432/postgres`, WAI_MOCK_DB_CA: CA };

const results = [];
async function step(name, fn) {
  const t = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name} (${Date.now() - t} ms)${detail ? ' · ' + detail : ''}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`FAIL ${name} (${Date.now() - t} ms) · ${String(e?.message ?? e).slice(0, 300)}`);
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
async function http(path, { method = 'GET', token, body, apikey = ANON, headers = {} } = {}) {
  const res = await fetch(GW + path, {
    method,
    headers: { apikey, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, json };
}
const rest = (path, o) => http(`/rest/v1/${path}`, o);
const edge = (token, body) => http('/functions/v1/werkstatt-ai', { method: 'POST', token, body, headers: { origin: ORIGIN } });
const users = {};
const now = () => Math.floor(Date.now() / 1000);

async function isolation() {
  // Tool failures are failures; only the specific "unreachable" outcomes count as isolated.
  const links = execFileSync('ip', ['-o', 'link', 'show'], { encoding: 'utf8' }).trim().split('\n');
  expect(links.length === 1 && /^\d+: lo: /.test(links[0]), `interfaces: ${links.map((l) => l.split(':')[1]).join(',')}`);
  const v4 = execFileSync('ip', ['-4', 'route', 'show'], { encoding: 'utf8' }).trim();
  expect(v4 === '', `ipv4 routes: ${v4}`);
  const v6 = execFileSync('ip', ['-6', 'route', 'show'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  expect(v6.every((r) => /\bdev lo\b/.test(r)), `ipv6 routes: ${v6.join('; ')}`);
  let dnsOutcome;
  try {
    await lookup('github.com');
    dnsOutcome = 'RESOLVED';
  } catch (e) {
    dnsOutcome = e.code;
  }
  expect(['ENOTFOUND', 'EAI_AGAIN'].includes(dnsOutcome), `dns lookup outcome ${dnsOutcome}`);
  const probes = [['169.254.169.254', 80], ['172.17.0.1', 80], ['140.82.112.3', 443], ['1.1.1.1', 443], ['2606:4700:4700::1111', 443]];
  for (const [host, port] of probes) {
    const outcome = await new Promise((resolve) => {
      const s = net.connect({ host, port });
      const done = (v) => (s.destroy(), resolve(v));
      s.setTimeout(3000, () => done('TIMEOUT'));
      s.on('connect', () => done('CONNECTED'));
      s.on('error', (e) => done(e.code));
    });
    expect(['ENETUNREACH', 'EHOSTUNREACH', 'EADDRNOTAVAIL'].includes(outcome), `${host}:${port} → ${outcome}`);
  }
  // Privilege boundary of the host-side test process (same identity as Edge, PWA server and browser).
  const status = readFileSync('/proc/self/status', 'utf8');
  expect(/^NoNewPrivs:\s*1$/m.test(status), 'no_new_privs not set');
  expect(/^CapEff:\s*0+$/m.test(status), 'effective capabilities present');
  const groups = process.getgroups();
  expect(groups.length === 0 || (groups.length === 1 && groups[0] === process.getgid()), `supplementary groups ${groups}`);
  expect(process.getuid() !== 0, 'running as root');
  for (const path of ['/run/docker.sock', '/run/containerd/containerd.sock', `${process.env.WAI_RUN}/docker.sock`, `${process.env.WAI_RUN}/containerd.sock`]) {
    const outcome = await new Promise((resolve) => {
      const s = net.connect({ path });
      s.on('connect', () => (s.destroy(), resolve('CONNECTED')));
      s.on('error', (e) => resolve(e.code));
    });
    expect(['EACCES', 'ENOENT', 'ECONNREFUSED'].includes(outcome), `${path} → ${outcome}`);
  }
  // Mount allowlist (systemd sandbox): read-only system and checkout, private /tmp, own tree writable only.
  const writeOutcome = (f) => {
    try {
      writeFileSync(f, 'x');
      return 'WRITTEN';
    } catch (e) {
      return e.code;
    }
  };
  for (const f of ['/usr/.wai-probe', `${REPO}/.wai-probe`, `${process.env.WAI_TOOLS}/.wai-probe`, `${SIGNALS}/.wai-probe`]) {
    const r = writeOutcome(f);
    expect(['EROFS', 'EACCES', 'EPERM'].includes(r), `${f} write → ${r}`);
  }
  expect(writeOutcome(`${OUT}/.wai-probe`) === 'WRITTEN', 'own output tree not writable');
  let home;
  try {
    home = readdirSync('/home').length;
  } catch (e) {
    home = e.code;
  }
  expect(home === 0 || ['EACCES', 'ENOENT'].includes(home), `/home visible (${home} entries)`);
  // Secrets that must stay unreadable to the test identity (missing paths are fine, readable ones fail).
  const secretFiles = ['/etc/shadow', `${process.env.WAI_RUN}/secrets/pg`, `${process.env.WAI_RUN}/secrets/jwt`,
    `${process.env.WAI_RUN}/secrets/edge.env`, `${process.env.WAI_RUN}/tls/ca.key`, `${process.env.WAI_RUN}/tls/server.key`,
    '/home/runner/actions-runner/.credentials', '/home/runner/actions-runner/.runner',
    '/home/runner/runners/.credentials'];
  for (const f of secretFiles) {
    let r;
    try {
      readFileSync(f);
      r = 'READABLE';
    } catch (e) {
      r = e.code;
    }
    expect(['EACCES', 'ENOENT'].includes(r), `${f} → ${r}`);
  }
  let rootDir;
  try {
    readdirSync('/root');
    rootDir = 'READABLE';
  } catch (e) {
    rootDir = e.code;
  }
  expect(['EACCES', 'ENOENT'].includes(rootDir), `/root → ${rootDir}`);
  return `lo only, no routes, dns ${dnsOutcome}, ${probes.length} external/metadata/host probes unreachable; uid ${process.getuid()} no_new_privs, caps 0, no supplementary groups, daemon sockets, run secrets, Edge env, TLS keys, runner credentials and /etc/shadow inaccessible; system, checkout, tools and signals read-only; /home hidden`;
}

async function main() {
  await step('isolation: namespace has no external route, DNS or metadata access', isolation);
  await step('health via gateway: auth, rest, storage, PWA', async () => {
    expect((await http('/auth/v1/health')).status === 200, 'auth');
    expect((await rest('')).status === 200, 'rest');
    expect((await http('/storage/v1/status')).status === 200, 'storage');
    const page = await fetch(`${ORIGIN}/index.html`);
    expect(page.status === 200 && (await page.text()).includes('werkstatt-ai.js'), 'PWA index on the app origin');
    expect((await fetch(`${GW}/index.html`)).status === 404, 'API origin serves the app');
    for (const path of ['/rest/v1/', '/auth/v1/health']) {
      const pre = await fetch(GW + path, { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization,apikey' } });
      const allow = pre.headers.get('access-control-allow-origin');
      expect(pre.status < 300 && (allow === ORIGIN || allow === '*'), `CORS preflight ${path} → ${pre.status}`);
    }
  });
  await step('schema: migrations 0001-0025 objects, RLS, grants', async () => {
    const [r] = await admin`select
      to_regclass('werkstatt_ai_private.request') is not null as ledger,
      (select relrowsecurity from pg_class where oid = 'public.customers'::regclass) as rls,
      has_table_privilege('anon', 'public.customers', 'select') as anon_customers,
      has_schema_privilege('authenticated', 'werkstatt_ai_private', 'usage') as auth_private,
      exists(select 1 from storage.buckets) as buckets,
      to_regprocedure('werkstatt_ai_private.quarantine_reserved(text,uuid,uuid,text)') is not null as quarantine,
      has_function_privilege('authenticated', 'werkstatt_ai_private.quarantine_reserved(text,uuid,uuid,text)', 'execute') as auth_quarantine`;
    expect(r.ledger && r.rls && r.buckets && r.quarantine, `objects ${JSON.stringify(r)}`);
    expect(!r.anon_customers && !r.auth_private && !r.auth_quarantine, `grants ${JSON.stringify(r)}`);
  });

  await step('GoTrue: synthetic users, password login, wrong password, unknown user', async () => {
    for (const k of ['a', 'b', 'c', 'r', 'd']) {
      const res = await http('/auth/v1/admin/users', {
        method: 'POST', apikey: SERVICE, token: SERVICE, body: { email: `${k}@wai.invalid`, password: `${PW}-${k}`, email_confirm: true },
      });
      expect(res.status === 200 && res.json?.id, `create ${k}: ${res.status}`);
      users[k] = { id: res.json.id };
    }
    execFileSync('psql', ['-h', 'localhost', '-U', 'supabase_admin', '-d', 'postgres', '-qAt', '-v', `ua=${users.a.id}`,
      '-v', `ub=${users.b.id}`, '-v', `ur=${users.r.id}`, '-v', `ud=${users.d.id}`, '-f', new URL('./fixtures.sql', import.meta.url).pathname],
      { env: { ...process.env, PGPASSFILE: `${SCR}/secrets/pgpass`, PGSSLMODE: 'verify-full', PGSSLROOTCERT: `${SCR}/secrets/ca.crt` }, stdio: ['ignore', 'ignore', 'inherit'] });
    for (const k of Object.keys(users)) {
      const res = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: `${k}@wai.invalid`, password: `${PW}-${k}` } });
      expect(res.status === 200 && typeof res.json?.access_token === 'string', `login ${k}: ${res.status}`);
      users[k].token = res.json.access_token;
    }
    // For the worker-kill test (run.sh): user A's session token, run-owned 0600 header file, never printed.
    writeFileSync(`${OUT}/lifecycle.headers`, `Authorization: Bearer ${users.a.token}\napikey: ${ANON}\n`, { mode: 0o600 });
    expect((await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: 'a@wai.invalid', password: 'wrong-password' } })).status === 400, 'wrong password accepted');
    expect((await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: 'nobody@wai.invalid', password: 'x'.repeat(12) } })).status === 400, 'unknown user accepted');
    const m = await admin`select company_id, user_id::text, role, active from public.company_memberships order by 1, 3`;
    const want = [['wai-a', users.a.id, 'manager'], ['wai-a', users.d.id, 'manager'], ['wai-a', users.r.id, 'mechanic'],
      ['wai-b', users.b.id, 'manager'], ['wai-b', users.d.id, 'manager']];
    expect(m.length === 5 && want.every(([c, u, r]) => m.some((x) => x.company_id === c && x.user_id === u && x.role === r && x.active)), 'fixture memberships');
    expect(!m.some((x) => x.user_id === users.c.id), 'non-member has a membership');
    return '5 users, fixtures and memberships verified';
  });

  await step('JWT: expired, wrong key and anon are rejected by PostgREST', async () => {
    const base = { sub: users.a.id, role: 'authenticated', aud: 'authenticated' };
    const expired = sign(JWT, { ...base, iat: now() - 7200, exp: now() - 60 });
    const wrong = sign('f'.repeat(64), { ...base, iat: now(), exp: now() + 600 });
    expect((await rest('customers?select=id', { token: expired })).status === 401, 'expired accepted');
    expect((await rest('customers?select=id', { token: wrong })).status === 401, 'wrong key accepted');
    const anon = await rest('customers?select=id');
    expect([401, 403].includes(anon.status), `anon status ${anon.status}`);
  });

  await step('RLS via PostgREST: two tenants, non-member, role separation, revocation', async () => {
    const mk = (token, company) => rest('customers', { method: 'POST', token, body: { company_id: company, last_name: 'Synthetic' }, headers: { Prefer: 'return=representation' } });
    const read = async (token, company) => (await rest(`customers?select=id&company_id=eq.${company}`, { token })).json;
    expect((await mk(users.a.token, 'wai-a')).status === 201, 'A cannot write own tenant');
    expect((await mk(users.b.token, 'wai-b')).status === 201, 'B cannot write own tenant');
    expect((await mk(users.a.token, 'wai-b')).status === 403, 'A wrote into B');
    expect((await mk(users.c.token, 'wai-a')).status === 403, 'non-member wrote');
    expect((await read(users.a.token, 'wai-b'))?.length === 0, 'A read B');
    expect((await read(users.b.token, 'wai-a'))?.length === 0, 'B read A');
    expect((await read(users.c.token, 'wai-a'))?.length === 0, 'non-member read');
    expect((await read(users.r.token, 'wai-a'))?.length === 1, 'mechanic cannot read own tenant customers');
    const books = await rest('expenses', { method: 'POST', token: users.r.token, body: { company_id: 'wai-a' } });
    expect(books.status === 403, `mechanic wrote expenses (${books.status})`);
    await admin`update public.company_memberships set active = false where user_id = ${users.r.id}`;
    expect((await read(users.r.token, 'wai-a'))?.length === 0, 'revoked user still reads');
    expect((await mk(users.r.token, 'wai-a')).status === 403, 'revoked user still writes');
    return 'cross-tenant, non-member, mechanic vs books, revoked (valid JWT) all denied';
  });

  await step('DENO-PROXY Edge (production index.ts) via gateway: auth chain, tenants, chat, idempotency', async () => {
    const usage = (t, c) => edge(t, { company_id: c, action: 'usage' });
    const a = await usage(users.a.token, 'wai-a');
    expect(a.status === 200 && a.json?.mode === 'mock' && a.json?.quota, `usage ${a.status}`);
    expect((await usage(users.a.token, 'wai-b')).status === 403, 'A used B');
    expect((await usage(users.c.token, 'wai-a')).status === 403, 'non-member used A');
    expect((await usage(users.r.token, 'wai-a')).status === 403, 'revoked user used A');
    expect((await usage(ANON, 'wai-a')).status === 401, 'anon key accepted as user');
    const expired = sign(JWT, { sub: users.a.id, role: 'authenticated', aud: 'authenticated', iat: now() - 7200, exp: now() - 60 });
    expect((await usage(expired, 'wai-a')).status === 401, 'expired JWT accepted');
    const id = crypto.randomUUID();
    const chat = await edge(users.a.token, { company_id: 'wai-a', request_id: id, message: 'Termin bitte', lang: 'de' });
    expect(chat.status === 200 && /Mustertext/.test(chat.json?.answer) && chat.json?.evidence?.[0]?.source === 'mock', `chat ${chat.status}`);
    expect((await edge(users.a.token, { company_id: 'wai-a', request_id: id, message: 'Termin bitte', lang: 'de' })).status === 409, 'replay accepted');
    const st = await edge(users.a.token, { company_id: 'wai-a', request_id: id, action: 'status' });
    expect(st.json?.state === 'settled', `status ${st.json?.state}`);
    const ar = await edge(users.b.token, { company_id: 'wai-b', request_id: crypto.randomUUID(), message: 'ترجم كلمة ورشة', lang: 'ar' });
    expect(ar.status === 200 && /ورشة/.test(ar.json?.answer), `ar chat ${ar.status}`);
    const rows = await admin`select * from werkstatt_ai_private.request`;
    expect(rows.length === 2 && rows.every((r) => r.state === 'settled'), 'ledger rows');
    expect(!JSON.stringify(rows).includes('Termin') && !JSON.stringify(rows).includes('ورشة'), 'message text stored');
    const sess = await admin`select a.usename, count(*) filter (where s.ssl)::int as tls, count(*) filter (where not s.ssl)::int as plain
      from pg_stat_activity a join pg_stat_ssl s using (pid)
      where a.usename in ('wai_edge', 'authenticator', 'supabase_auth_admin', 'supabase_storage_admin') group by 1`;
    const by = Object.fromEntries(sess.map((r) => [r.usename, r]));
    for (const u of ['wai_edge', 'authenticator', 'supabase_auth_admin', 'supabase_storage_admin']) {
      expect(by[u]?.tls >= 1 && by[u]?.plain === 0, `${u} sessions tls=${by[u]?.tls} plain=${by[u]?.plain}`);
    }
    return 'DE+AR answers, replay 409, ledger settled without text; DB sessions all TLS: Edge and the harness admin ' +
      'verify-full (CA+hostname), GoTrue and PostgREST configured verify-full, Storage require (encrypted, not verified)';
  });

  await step('kill switches: platform budget off, workshop entitlement off', async () => {
    await admin`update werkstatt_ai_private.budget set enabled = false where scope = ''`;
    const off = await edge(users.a.token, { company_id: 'wai-a', action: 'usage' });
    await admin`update werkstatt_ai_private.budget set enabled = true where scope = ''`;
    expect(off.status === 503 && off.json?.code === 'DISABLED', `platform off → ${off.status}`);
    await admin`update werkstatt_ai_private.entitlement set active = false where company_id = 'wai-a'`;
    const ent = await edge(users.a.token, { company_id: 'wai-a', action: 'usage' });
    await admin`update werkstatt_ai_private.entitlement set active = true where company_id = 'wai-a'`;
    expect(ent.status === 403, `entitlement off → ${ent.status}`);
  });

  await step('caps: 100 concurrent reservations on the real schema (global 700, two tenants 300)', async () => {
    const actors = Array.from({ length: 100 }, () => crypto.randomUUID());
    const tenant = (i) => (i % 2 === 0 ? 'wai-a' : 'wai-b');
    const companies = actors.map((_, i) => tenant(i));
    await admin`insert into auth.users (id, aud, role, email) select id, 'authenticated', 'authenticated', id || '@wai.invalid' from unnest(${actors}::uuid[]) id`;
    await admin`insert into public.company_memberships (company_id, user_id, role)
      select c, id, 'manager' from unnest(${actors}::uuid[], ${companies}::text[]) t(id, c)`;
    // Every synthetic actor must be an active manager of exactly the tenant it will reserve for.
    const rows = await admin`select user_id::text as u, company_id as c from public.company_memberships where user_id = any(${actors}::uuid[]) and active`;
    expect(rows.length === 100 && rows.every((r) => r.c === tenant(actors.indexOf(r.u))), 'actor/tenant fixture mapping');
    const pool = postgres(dbOptions((k) => edgeEnv[k]));
    try {
      const db = ledger(pool);
      const lease = { model: 'gpt-6-luna', tariff: 'harness', fingerprint: 'a'.repeat(64), amount: 100 };
      const out = [];
      for (const [g, t, want] of [[700, 100000000, 7], [100000000, 300, 6]]) {
        await admin`truncate werkstatt_ai_private.request`;
        await admin`update werkstatt_ai_private.budget set cap = case when scope = '' then ${g}::bigint else ${t}::bigint end`;
        const r = await Promise.all(actors.map((u, i) => db.access({ company: tenant(i), user: u, id: crypto.randomUUID() }, lease)));
        const won = r.filter((x) => x.state === 'new').length;
        const other = r.filter((x) => x.state !== 'new' && x.code !== 'LIMIT');
        expect(other.length === 0, `unexpected outcomes ${JSON.stringify(other.slice(0, 3))}`);
        expect(won === want && r.filter((x) => x.code === 'LIMIT').length === 100 - want, `global ${g} tenant ${t}: ${won}`);
        out.push(won);
      }
      await admin`truncate werkstatt_ai_private.request`;
      await admin`update werkstatt_ai_private.budget set cap = 100000000`;
      const same = { company: 'wai-a', user: actors[0], id: crypto.randomUUID() };
      const r = await Promise.all(Array.from({ length: 100 }, () => db.access(same, lease)));
      expect(r.filter((x) => x.state === 'new').length === 1 && r.filter((x) => x.code === 'DUPLICATE').length === 99,
        `idempotency ${JSON.stringify([...new Set(r.map((x) => x.state ?? x.code))])}`);
      expect((await db.settle(same, null)) === 'uncertain' && (await db.settle(same, 0)) === undefined, 'uncertain settlement');
      const [c] = await admin`select sum(coalesce(actual, reserved))::int as cost from werkstatt_ai_private.request`;
      expect(c.cost === 100, 'uncertain charge released');
      return `reserved ${out.join(' / ')}; 100 identical ids → 1; uncertain stays charged`;
    } finally {
      await pool.end({ timeout: 2 });
    }
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function lifecycle() {
  // Handshake with run.sh (root) through marker files in a run-owned directory: ready → killed → recovered → restarted.
  // Own markers (ready, recovered) in the test identity's tree; root's signals (killed, restarted) in a root-owned
  // directory the test identity can only read. Root never writes into a user-controlled path.
  const dir = `${OUT}/lifecycle`;
  const waitFor = async (name, ms) => {
    for (let t = 0; t < ms; t += 20) {
      if (existsSync(`${SIGNALS}/${name}`)) return;
      await sleep(20);
    }
    throw new Error(`no "${name}" marker within ${ms} ms`);
  };
  const headers = Object.fromEntries(readFileSync(`${OUT}/lifecycle.headers`, 'utf8').trim().split('\n')
    .map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  const id = crypto.randomUUID();
  const send = () => fetch(`${GW}/functions/v1/werkstatt-ai`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { ...headers, 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ company_id: 'wai-a', request_id: id, message: 'Hilfe bitte', lang: 'de' }),
  }).then((r) => r.status, (e) => e.name);
  const holder = postgres({ host: 'localhost', port: 5432, database: 'postgres', user: 'supabase_admin', password: sec('pg'),
    ssl: { ca: [CA], rejectUnauthorized: true, servername: 'localhost' }, max: 1, onnotice: () => {}, prepare: false });
  let row;
  try {
    await step('DENO-PROXY worker killed while provably blocked after a committed reservation', async () => {
      await admin`insert into werkstatt_ai_private.wai_harness_hold values (${id})`;
      const [{ locked }] = await holder`select pg_try_advisory_lock(424242) as locked`;
      expect(locked === true, 'advisory lock not acquired');
      const pending = send();
      let backend;
      for (let i = 0; i < 300 && !backend; i++) {
        const [r] = await admin`select state from werkstatt_ai_private.request where request_id = ${id}`;
        const w = await admin`select pid from pg_stat_activity where usename = 'wai_edge' and wait_event_type = 'Lock' and wait_event = 'advisory'`;
        if (r?.state === 'reserved' && w.length === 1) backend = w[0].pid;
        else await sleep(10);
      }
      expect(backend, 'never observed a committed reservation with the worker blocked in settle()');
      writeFileSync(`${dir}/ready`, String(backend));
      await waitFor('killed', 1500); // inside the 2 s lock_timeout of the blocked settlement
      let gone = false;
      for (let i = 0; i < 100 && !gone; i++) {
        gone = (await admin`select 1 from pg_stat_activity where pid = ${backend}`).length === 0;
        if (!gone) await sleep(20);
      }
      expect(gone, 'worker database session still alive after the kill');
      const status = await pending;
      expect(status !== 200, `request completed with ${status} despite the kill`);
      [row] = await admin`select state, actual, reserved, period::text, company_id from werkstatt_ai_private.request where request_id = ${id}`;
      expect(row?.state === 'reserved' && row.actual === null && row.reserved > 0, `row after kill ${JSON.stringify(row)}`);
      return `reservation committed, worker blocked in settle() (backend ${backend}), killed, session gone, client saw ${status}, row still reserved`;
    });
  } finally {
    await holder`select pg_advisory_unlock_all()`.catch(() => {});
    await holder.end({ timeout: 2 });
    await admin`delete from werkstatt_ai_private.wai_harness_hold where request_id = ${id}`;
  }
  await step('orphan recovery keeps the full charge in both budgets; replay denied after restart', async () => {
    expect(row?.state === 'reserved', 'no orphan from the previous step');
    const totals = async () => (await admin`select
      (select sum(coalesce(actual, reserved)) from werkstatt_ai_private.request where period = ${row.period}::date)::bigint as global,
      (select sum(coalesce(actual, reserved)) from werkstatt_ai_private.request where period = ${row.period}::date and company_id = ${row.company_id})::bigint as tenant`)[0];
    const before = await totals();
    await admin`update werkstatt_ai_private.request set created_at = created_at - interval '16 minutes' where request_id = ${id}`;
    const [q] = await admin`select werkstatt_ai_private.quarantine_reserved(company_id, actor, request_id, 'harness-kill-test') as s
      from werkstatt_ai_private.request where request_id = ${id}`;
    expect(q.s === 'uncertain', 'quarantine');
    const [after] = await admin`select state, actual, reserved from werkstatt_ai_private.request where request_id = ${id}`;
    expect(after.state === 'uncertain' && after.actual === null && after.reserved === row.reserved, 'charge changed');
    const now2 = await totals();
    expect(now2.global === before.global && now2.tenant === before.tenant && BigInt(now2.tenant) >= BigInt(row.reserved),
      'budget totals changed');
    writeFileSync(`${dir}/recovered`, '1');
    await waitFor('restarted', 45000);
    expect((await send()) === 409, 'replay after restart not denied');
    const st = await http('/functions/v1/werkstatt-ai', { method: 'POST', token: headers.Authorization.slice(7),
      body: { company_id: 'wai-a', request_id: id, action: 'status' }, headers: { origin: ORIGIN } });
    expect(st.json?.state === 'uncertain', `status after restart ${st.json?.state}`);
    return `uncertain, reserved ${after.reserved} kept in platform (${now2.global}) and workshop (${now2.tenant}) totals; replay 409 after restart`;
  });
}

const [mode] = process.argv.slice(2);
try {
  if (mode === 'main') await main();
  else if (mode === 'lifecycle') await lifecycle();
  else throw new Error('usage: suite.mjs main | lifecycle');
} finally {
  await admin.end({ timeout: 2 });
}
writeFileSync(`${OUT}/suite-${mode}.json`, JSON.stringify(results));
const failed = results.filter((r) => !r.ok).length;
console.log(`suite ${mode}: ${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed || results.length === 0 ? 1 : 0;
