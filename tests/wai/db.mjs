import { testProof } from './proof.mjs';
import { testEntry } from './entry.mjs';
import { testLimits } from './limits.mjs';
import { testInvariants } from './invariants.mjs';
import postgres from 'postgres';
import assert from 'node:assert/strict';
import { ledger } from '../../supabase/functions/werkstatt-ai/ledger.mjs';
import { handler } from '../../supabase/functions/werkstatt-ai/core.mjs';
const host = Deno.args[0];
assert.match(host, /^\/tmp\/wai-pg\.\w{8}$/);
const sql = postgres({
  host,
  user: 'supabase_admin',
  database: 'postgres',
  port: 5432,
  max: 105,
  onnotice: () => {},
});
const setup = postgres({
  host,
  user: 'supabase_admin',
  database: 'postgres',
  port: 5432,
  max: 1,
  onnotice: () => {},
});
const restricted = postgres({
  host,
  user: 'supabase_admin',
  database: 'postgres',
  port: 5432,
  prepare: false,
  max: 1,
  onnotice: () => {},
});
const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0'))
  .join('');
const invoke = (user, payload) =>
  sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`select set_config('request.jwt.claims',${
      JSON.stringify({ role: 'authenticated', sub: user })
    },true)`;
    const [r] = await tx`select public.wai_mock_v1(${payload.p_body},${payload.p_mac}) as result`;
    return r.result;
  });
const client = (user) => ledger(user, secret, (p) => invoke(user, p));
const db = {
  admit: (user, c = ctx('a', user)) => client(user).admit(user, c),
  access: (c, l, s) => client(c.user).access(c, l, s),
  settle: (c, a, s) => client(c.user).settle(c, a, s),
  beat: (c, l) => client(c.user).beat(c, l),
};
const uuid = () => crypto.randomUUID();
const actor = uuid();
const ctx = (company = 'a', user = actor) => ({ company, user, id: uuid() });
const lease = {
  model: 'gpt-6-luna',
  tariff: 'mock-2026-12-20-v1',
  fingerprint: 'a'.repeat(64),
  amount: 2640,
};
const reserve = (c) => db.access(c, lease);
const rows = async () => await sql`select * from werkstatt_ai_private.request`;
const migration = (name) => Deno.readTextFile('supabase/migrations/' + name + '.sql');
async function reset(global = 100000, tenant = 100000) {
  await sql`truncate werkstatt_ai_private.request`;
  await sql`update werkstatt_ai_private.budget set enabled=true,turn_cap=100,
    cap=case when scope='' then ${global}::bigint else ${tenant}::bigint end`;
}
try {
  // Synthetic Supabase Auth boundary. Reuse actual membership RLS, role and lock helpers.
  await setup.unsafe(`
    create role postgres login createrole nosuperuser nobypassrls;
    grant create on database postgres to postgres;
    alter schema public owner to postgres;
    create role anon; create role authenticated; create role service_role;
    create schema extensions; create extension pgcrypto with schema extensions;
    create schema storage; create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key,bucket_id text,name text);
    create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
        nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
    grant usage on schema auth to authenticated,postgres;
    grant select,references on auth.users to postgres;
    grant usage on schema storage to postgres;
    alter table storage.objects owner to postgres;
    alter table storage.buckets owner to postgres;
    alter schema extensions owner to postgres;
    grant execute on function extensions.hmac(bytea,bytea,text) to postgres with grant option;
    set session authorization postgres;`);
  const files = Array.from(Deno.readDirSync('supabase/migrations')).map((f) => f.name).filter((f) =>
    f.endsWith('.sql')
  ).sort();
  assert.equal(files.length, 57);
  for (const file of files.slice(0, 26)) {
    await setup.unsafe(await migration(file.slice(0, -4)));
  }
  const forward = Deno.args[1] === 'forward';
  if (forward) await setup`insert into werkstatt_ai_private.throttle(actor,hits) values(${actor},7)`;
  await setup.unsafe(await migration('0027_werkstatt_ai_rpc'));
  const [rights] = await setup`select current_user as migrator,
    has_schema_privilege(current_user,'auth','usage with grant option') as can_grant,
    has_schema_privilege('wai_rpc_owner','auth','usage') as can_read`;
  assert.deepEqual({ ...rights }, { migrator: 'postgres', can_grant: false, can_read: false });
  if (forward) {
    await assert.rejects(db.admit(actor), (e) => e.code === '42501' && e.message.includes('schema auth'));
    console.log('0027 reproduced auth schema 42501 on managed-style PG roles');
  }
  const upgrade = await migration('0028_werkstatt_ai_identity');
  const body = (source) => source.split('set lock_timeout=')[1].split('end $$;')[0];
  assert.equal(
    body(upgrade),
    body(await migration('0027_werkstatt_ai_rpc')).replace(
      'u uuid := auth.uid()',
      'u uuid := werkstatt_ai_private.request_actor()',
    ),
  );
  if (forward) {
    // A missing grant must abort the complete upgrade, not merely warn.
    await setup`revoke update(actual) on werkstatt_ai_private.request from wai_rpc_owner`;
    await assert.rejects(setup.unsafe(upgrade), /Unexpected WAI column privileges/);
    await setup`rollback`;
    assert.equal(
      (await setup`select to_regprocedure('werkstatt_ai_private.request_actor()') as f`)[0].f,
      null,
    );
    await setup`grant update(actual) on werkstatt_ai_private.request to wai_rpc_owner`;
  }
  await setup.unsafe(upgrade);
  const links = await sql`select member::regrole::text as member,roleid::regrole::text as target,
    admin_option,inherit_option,set_option from pg_auth_members
    where member='wai_rpc_owner'::regrole or roleid='wai_rpc_owner'::regrole`;
  assert.deepEqual(links.map((row) => ({ ...row })), [{
    member: 'postgres',
    target: 'wai_rpc_owner',
    admin_option: true,
    inherit_option: false,
    set_option: false,
  }]);
  const [effective] = await sql`select has_schema_privilege('wai_rpc_owner','auth','usage') as can_auth,
    has_table_privilege('wai_rpc_owner','public.company_memberships','select') as can_members,
    has_function_privilege('wai_rpc_owner','werkstatt_ai_private.request_actor()','execute') as can_claims,
    has_function_privilege('authenticated','public.wai_mock_v1(text,text)','execute') as can_rpc`;
  assert.deepEqual({ ...effective }, {
    can_auth: false,
    can_members: false,
    can_claims: true,
    can_rpc: true,
  });
  console.log('0028 effective ACLs, RLS, no Auth usage, sole creator ADMIN without SET/INHERIT OK');
  const limits = await migration('0029_werkstatt_ai_limits');
  if (forward) {
    // 0029 must also abort completely when an expected grant is missing.
    await setup`revoke delete on werkstatt_ai_private.proof from wai_rpc_owner`;
    await assert.rejects(setup.unsafe(limits), /Unexpected WAI table privileges/);
    await setup`rollback`;
    assert.equal((await setup`select to_regclass('werkstatt_ai_private.capacity') as t`)[0].t, null);
    await setup`grant delete on werkstatt_ai_private.proof to wai_rpc_owner`;
  }
  await setup.unsafe(limits);
  assert.deepEqual(
    (await sql`select member::regrole::text as member,admin_option,inherit_option,set_option from pg_auth_members
      where member='wai_rpc_owner'::regrole or roleid='wai_rpc_owner'::regrole`).map((row) => ({ ...row })),
    [{ member: 'postgres', admin_option: true, inherit_option: false, set_option: false }],
  );
  const [shared] = await sql`select has_table_privilege('wai_rpc_owner','werkstatt_ai_private.capacity','insert,delete,truncate') as write,
    has_column_privilege('wai_rpc_owner','werkstatt_ai_private.capacity','admit_cap','update') as tune,
    has_column_privilege('wai_rpc_owner','werkstatt_ai_private.capacity','hits','update') as count,
    has_schema_privilege('wai_rpc_owner','public','create') as ddl,
    has_any_column_privilege('authenticated','werkstatt_ai_private.capacity','select,insert,update') as app`;
  assert.deepEqual({ ...shared }, { write: false, tune: false, count: true, ddl: false, app: false });
  console.log('0029 capacity table, sweep policies, unchanged role links and effective ACLs OK');
  const invariants = await migration('0030_werkstatt_ai_invariants');
  if (forward) {
    // A policy added out of band widens the OR of all rules. 0030 must refuse it.
    await setup`create policy extra on werkstatt_ai_private.proof for delete to wai_rpc_owner using(true)`;
    await assert.rejects(setup.unsafe(invariants), /Unexpected WAI policies/);
    await setup`rollback`;
    assert.equal((await setup`select to_regprocedure('werkstatt_ai_private.maintain(integer)') as f`)[0].f, null);
    await setup`drop policy extra on werkstatt_ai_private.proof`;
  }
  if (forward) {
    // Live 0029 state: nonces, a finished call that holds its locks and one that still waits.
    await sql`insert into werkstatt_ai_private.signer(material) values(decode(${secret},'hex'))`;
    await sql`insert into werkstatt_ai_private.capacity(admit_cap,reserved_cap,proof_cap) values(100,100,8)`;
    await sql`insert into werkstatt_ai_private.proof
      select ${actor},gen_random_uuid(),clock_timestamp()+interval '20 seconds' from generate_series(1,9)`;
    await assert.rejects(setup.unsafe(invariants), /live nonces above proof_cap/);
    await setup`rollback`;
    await sql`truncate werkstatt_ai_private.proof`;
    await sql`insert into werkstatt_ai_private.proof
      select ${actor},gen_random_uuid(),clock_timestamp()+a::interval
      from unnest(array['20 seconds','20 seconds','20 seconds','-1 second','-2 minutes']) a`;
    let packet;
    await ledger(actor, secret, (p) => {
      packet = p;
      return { code: 'DENIED' };
    }).access({ company: 'a', user: actor });
    let release, entered;
    const gate = new Promise((done) => release = done);
    const inside = new Promise((done) => entered = done);
    const holder = sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ role: 'authenticated', sub: actor })},true)`;
      const [r] = await tx`select public.wai_mock_v1(${packet.p_body},${packet.p_mac}) as result`;
      entered();
      await gate;
      return r.result;
    });
    await inside;
    const change = setup.unsafe(invariants).execute();
    await new Promise((done) => setTimeout(done, 300));
    const old = assert.rejects(
      ledger(actor, secret, (p) => invoke(actor, p)).access({ company: 'a', user: actor }),
      (e) => e.code === '23502',
    );
    await new Promise((done) => setTimeout(done, 300));
    release();
    assert.deepEqual(await holder, { code: 'DENIED' });
    await change;
    await old;
    const slots = await sql`select slot,expires>clock_timestamp() as live from werkstatt_ai_private.proof order by slot`;
    assert.deepEqual(slots.map((x) => x.slot), [0, 1, 2, 3, 4], 'the old call swept the two-minute row');
    assert.ok(slots.every((x) => x.live === x.slot > 0));
    assert.deepEqual(await invoke(actor, packet), { error: 'invalid' }, '0029 nonce stays protected');
    await sql`delete from werkstatt_ai_private.capacity`;
    await sql`truncate werkstatt_ai_private.proof,werkstatt_ai_private.signer`;
    console.log('0030 on live 0029 state: waits, live nonces take slots, a waiting old call fails whole, replay kept OK');
  } else await setup.unsafe(invariants);
  assert.deepEqual(
    (await sql`select member::regrole::text as member,admin_option,inherit_option,set_option from pg_auth_members
      where member='wai_rpc_owner'::regrole or roleid='wai_rpc_owner'::regrole`).map((row) => ({ ...row })),
    [{ member: 'postgres', admin_option: true, inherit_option: false, set_option: false }],
  );
  assert.equal(
    (await sql`select count(*)::int as n from pg_indexes where schemaname='werkstatt_ai_private'
      and tablename='proof' and indexdef like '%(expires)'`)[0].n,
    1,
  );
  console.log('0030 pinned policy set, refused extra policy, single expiry index, unchanged role links OK');
  await setup.unsafe(await migration('0031_werkstatt_ai_report'));
  await setup.unsafe(await migration('0032_werkstatt_ai_web'));
  // A second run finds another body and changes nothing.
  await assert.rejects(setup.unsafe(await migration('0032_werkstatt_ai_web')), /not the version of 0030/);
  await setup.unsafe('rollback');
  await setup.unsafe(await migration('0033_repair_diagnoses'));
  await setup.unsafe(await migration('0034_werkstatt_ai_voice'));
  await setup.unsafe(await migration('0035_maxi_log'));
  await setup.unsafe(await migration('0036_maxi_package'));
  await assert.rejects(setup.unsafe(await migration('0036_maxi_package')));
  await setup.unsafe('rollback');
  await setup.unsafe(await migration('0037_maxi_guard'));
  await assert.rejects(setup.unsafe(await migration('0037_maxi_guard')));
  await setup.unsafe('rollback');
  // Without pg_cron nothing is scheduled and nothing fails.
  await setup.unsafe(await migration('0038_maxi_schedule'));
  await setup.unsafe(await migration('0039_workshop_docs'));
  await setup.unsafe(await migration('0040_account_prefs'));
  await setup.unsafe(await migration('0041_ocr_fair_use'));
  await setup.unsafe(await migration('0042_docs_versions'));
  await setup.unsafe(await migration('0043_calls_proof'));
  await setup.unsafe(await migration('0044_own_chats'));
  await setup.unsafe(await migration('0045_ocr_lock'));
  await setup.unsafe(await migration('0046_review_a3'));
  await setup.unsafe(await migration('0047_ocr_workshop'));
  await setup.unsafe(await migration('0048_review_a4'));
  await setup.unsafe(await migration('0050_maxi_owner'));
  await setup.unsafe(await migration('0051_old_invoices'));
  await setup.unsafe(await migration('0053_tyre_storage'));
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const [r] = await sql`select has_any_column_privilege(${role},'werkstatt_ai_private.report','select,insert,update') as t,
      has_function_privilege(${role},'public.wai_report_v1(text,text,text,text)','execute') as f`;
    assert.deepEqual({ ...r }, { t: false, f: role === 'authenticated' });
  }
  if (Deno.args[1] === 'clean') {
    for (const table of ['request', 'throttle', 'budget', 'entitlement', 'proof', 'signer', 'capacity', 'report', 'package']) {
      const [row] = await setup.unsafe('select count(*)::int as n from werkstatt_ai_private.' + table);
      assert.equal(row.n, 0);
    }
    await setup.end();
    console.log('empty 0001–0053 with platform stubs, no default entitlement, signer, budget or capacity OK');
    Deno.exit(0);
  }
  assert.equal(Deno.args[1], 'forward');
  assert.equal((await sql`select hits from werkstatt_ai_private.throttle`)[0].hits, 7);
  await sql`truncate werkstatt_ai_private.throttle`;
  await assert.rejects(db.admit(actor), /UNAVAILABLE/);
  await sql`insert into werkstatt_ai_private.signer(material) values(decode(${secret},'hex'))`;
  // Valid proof, but no capacity row: closed, and distinguishable from a rate limit.
  assert.equal(await db.admit(actor), 'DISABLED');
  assert.deepEqual(await db.access({ company: 'a', user: actor }), { code: 'DISABLED' });
  assert.deepEqual(await reserve(ctx()), { code: 'DISABLED' });
  for (const table of ['throttle', 'proof', 'request']) {
    const [row] = await sql.unsafe('select count(*)::int as n from werkstatt_ai_private.' + table);
    assert.equal(row.n, 0, 'disabled writes nothing: ' + table);
  }
  await sql`insert into werkstatt_ai_private.capacity(admit_cap,reserved_cap,proof_cap) values(100000,10000,10000)`;
  await sql`truncate werkstatt_ai_private.proof`;
  console.log(
    'clean migration replay 0001–0026 with platform stubs, 0027→0028→0029→0030 forward preserved state, missing key and missing capacity closed OK',
  );
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await assert.rejects(
      sql.begin(async (tx) => {
        await tx.unsafe('set local role ' + role);
        await tx`select * from werkstatt_ai_private.request`;
      }),
      (e) => e.code === '42501',
    );
  }
  // Inspect the exact NOLOGIN definer without granting it to another role.
  await restricted`set session authorization wai_rpc_owner`;
  for (
    const statement of [
      'select * from auth.users',
      'select * from public.company_memberships',
      'delete from werkstatt_ai_private.request',
      'update werkstatt_ai_private.request set reserved=0',
      'set role service_role',
    ]
  ) {
    await assert.rejects(restricted.unsafe(statement), (e) => e.code === '42501');
  }
  await restricted`select set_config('request.jwt.claims',${
    JSON.stringify({ role: 'authenticated', sub: actor })
  },false)`;
  const people = Array.from({ length: 100 }, () => uuid());
  await sql`insert into auth.users select unnest(${[actor, ...people]}::uuid[])`;
  await sql`insert into public.company_memberships(company_id,user_id,role)
    select c,id,'manager' from auth.users cross join unnest(array['a','b']) c`;
  await sql`insert into werkstatt_ai_private.entitlement
    (company_id,plan,active,expires_at,changed_by,reason)
    select c,'pilot_mock',true,now()+interval '1 hour',${actor},'pilot' from unnest(array['a','b']) c`;
  assert.equal((await reserve(ctx())).code, 'DISABLED');
  await sql`insert into werkstatt_ai_private.budget(scope,period,cap,turn_cap)
    select c,date_trunc('month',now() at time zone 'Europe/Berlin')::date,100000,100
    from unnest(array['','a','b']) c`;
  assert.equal((await reserve(ctx())).code, 'DISABLED');
  await reset();
  // 0037: without a package nothing runs, not even with permission and budget.
  assert.equal((await reserve(ctx())).code, 'PACKAGE_MISSING');
  const wide = () => sql`insert into werkstatt_ai_private.package(company_id,plan,starts,ends,extra_requests,extra_minutes,cap,staff)
    select c,'live',now()-interval '90 days',now()+interval '90 days',100000,100000,1000000000,true from unnest(array['a','b']) c`;
  await wide();
  await assert.rejects(
    restricted`update werkstatt_ai_private.budget set enabled=false`,
    (e) => e.code === '42501',
  );
  await assert.rejects(
    restricted`update werkstatt_ai_private.entitlement set active=false`,
    (e) => e.code === '42501',
  );
  console.log('restricted non-owner, no bypass RLS, configuration writes denied OK');
  for (const role of ['mechanic', 'office', 'developer', 'accountant', 'warehouse', 'unknown', 'manager']) {
    await sql`update public.company_memberships set role=${role} where user_id=${actor} and company_id='a'`;
    assert.equal(
      !!(await db.access({ user: actor, company: 'a' })).quota,
      ['manager', 'developer', 'mechanic', 'office'].includes(role),
    );
  }
  await sql`update public.company_memberships set active=false where company_id='b' and user_id=${actor}`;
  assert.equal((await reserve(ctx('b'))).code, 'DENIED');
  assert.equal((await reserve(ctx('a', uuid()))).code, 'DENIED');
  await sql`insert into public.workshop_access(company_id,plan) values ('a','locked')`;
  assert.equal((await reserve(ctx())).code, 'DENIED');
  await sql`update public.workshop_access set plan='active'`;
  await sql`update werkstatt_ai_private.entitlement set expires_at=now() where company_id='a'`;
  assert.equal((await reserve(ctx())).code, 'DENIED');
  await sql`update werkstatt_ai_private.entitlement set expires_at=now()+interval '1 hour' where company_id='a'`;
  assert.equal((await rows()).length, 0);
  console.log('role matrix, RLS, inactive, locked, expired and missing access OK');
  // Hold platform row while a legitimate reservation waits. Denied calls
  // and reads must still finish without a lock timeout or another firm's data.
  const other = ctx('b', people[0]);
  assert.equal((await reserve(other)).state, 'new');
  let waiting;
  await sql.begin(async (tx) => {
    await tx`select * from werkstatt_ai_private.budget where scope='' for update`;
    waiting = reserve(ctx());
    const probes = await Promise.all(
      Array.from(
        { length: 24 },
        (_, i) =>
          i % 3 === 0
            ? reserve(ctx('b'))
            : i % 3 === 1
            ? db.access({ company: 'a', user: actor })
            : db.access({ ...other, company: 'a' }),
      ),
    );
    for (const [i, result] of probes.entries()) {
      if (i % 3 === 0) assert.deepEqual(result, { code: 'DENIED' });
      else {
        assert.equal(result.quota.used, 0);
        if (i % 3 === 2) assert.equal(result.state, 'missing');
      }
    }
    assert.equal((await db.access(other)).state, 'reserved');
    assert.deepEqual(await reserve(other), { code: 'DUPLICATE' });
    assert.deepEqual(await db.access({ ...other, user: actor }), { code: 'DENIED' });
  });
  assert.equal((await waiting).state, 'new');
  assert.equal((await rows()).length, 2);
  // Observe the real wait, then revoke access before the second check.
  await sql.begin(async (tx) => {
    await tx`select * from werkstatt_ai_private.budget where scope='' for update`;
    waiting = reserve(ctx('a', people[1]));
    for (let i = 0;; i++) {
      const [row] = await sql`select exists(select 1 from pg_stat_activity where usename='supabase_admin'
        and wait_event_type='Lock' and query like '%wai_mock_v1%') as waiting`;
      if (row.waiting) break;
      assert.ok(i < 100, 'reservation did not reach global lock');
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await sql`update public.company_memberships set active=false where company_id='a' and user_id=${
      people[1]
    }`;
  });
  assert.deepEqual(await waiting, { code: 'DENIED' });
  assert.equal((await rows()).length, 2);
  await sql`update public.company_memberships set active=true where company_id='a' and user_id=${people[1]}`;
  console.log(
    'held global row: mixed probes completed, legitimate reservation proceeded, revocation denied OK',
  );
  const rateActor = uuid();
  const admitted = await Promise.all(Array.from({ length: 50 }, () => db.admit(rateActor)));
  assert.equal(admitted.filter(Boolean).length, 40);
  assert.equal(await db.admit(uuid()), true);
  await sql`update werkstatt_ai_private.throttle set started=now()-interval '61 seconds' where actor=${rateActor}`;
  assert.equal(await db.admit(rateActor), true);
  console.log('shared actor throttle: 40/50, independent actor and window reset OK');
  await reset();
  await sql`truncate werkstatt_ai_private.throttle`;
  for (const [global, tenant, expected] of [[18480, 100000, 7], [100000, 7920, 6]]) {
    await reset(global, tenant);
    const results = await Promise.all(people.map((p, i) => reserve(ctx(i % 2 ? 'a' : 'b', p))));
    assert.equal(results.filter((r) => r.state === 'new').length, expected);
    assert.equal(results.filter((r) => r.code === 'LIMIT').length, 100 - expected);
    const entries = await rows();
    assert.equal(entries.length, expected);
    for (const c of ['a', 'b']) assert.ok(entries.filter((r) => r.company_id === c).length * 2640 <= tenant);
    console.log('100 workers, global', global, 'tenant', tenant, 'reserved', entries.length * 2640);
  }
  await reset(2640, 2640);
  const c = ctx();
  const results = await Promise.all(Array.from({ length: 100 }, () => reserve(c)));
  assert.equal(results.filter((r) => r.state === 'new').length, 1);
  assert.equal(results.filter((r) => r.code === 'DUPLICATE').length, 99);
  assert.equal((await db.access(c, { ...lease, fingerprint: 'b'.repeat(64) })).code, 'CONFLICT');
  assert.equal((await db.access({ ...c, user: people[0] })).state, 'missing');
  assert.equal(await db.settle(c, null), 'uncertain');
  assert.equal(await db.settle(c, 0), undefined);
  const forced = await restricted`update werkstatt_ai_private.request set state='settled',actual=0
    where request_id=${c.id} returning state`;
  assert.equal(forced.length, 0);
  assert.equal((await db.access(c)).state, 'uncertain');
  assert.equal((await reserve(ctx())).code, 'LIMIT');
  await reset();
  for (let i = 0; i < 10; i++) {
    const item = ctx();
    assert.equal((await reserve(item)).state, 'new');
    assert.equal(await db.settle(item, 30), 'settled');
    assert.equal(await db.settle(item, 0), undefined);
  }
  assert.equal((await reserve(ctx())).code, 'LIMIT');
  await reset();
  await reserve(ctx());
  await reserve(ctx());
  assert.equal((await reserve(ctx())).code, 'LIMIT');
  await reset();
  await sql`update werkstatt_ai_private.budget set turn_cap=1 where scope='a'`;
  await reserve(ctx());
  assert.equal((await reserve(ctx('a', people[1]))).code, 'LIMIT');
  const [dates] =
    await sql`select date_trunc('month',timestamptz '2026-03-31 22:00Z' at time zone 'Europe/Berlin')::date::text as start`;
  assert.equal(dates.start, '2026-04-01');
  await reset();
  const old = ctx();
  await reserve(old);
  await sql`insert into werkstatt_ai_private.budget select scope,period-interval '1 month',cap,turn_cap,enabled from werkstatt_ai_private.budget`;
  await sql`update werkstatt_ai_private.request set period=period-interval '1 month'`;
  assert.equal(await db.settle(old, 25), 'settled');
  assert.equal((await db.access(old)).quota.used, 0);
  assert.equal((await reserve(old)).code, 'DUPLICATE');
  console.log('idempotency, unknown, limits and Berlin period OK');
  await reset();
  const deps = { db, verify: () => actor, enabled: true, key: 'x'.repeat(32), model: lease.model };
  const post = (id, extra = {}) =>
    handler({ ...deps, ...extra })(
      new Request('http://localhost', {
        method: 'POST',
        headers: { authorization: 'Bearer synthetic', 'content-type': 'application/json' },
        body: JSON.stringify({ company_id: 'a', request_id: id, lang: 'de', message: 'Hilfe' }),
      }),
    );
  const id = uuid();
  assert.equal((await post(id)).status, 200);
  assert.equal((await post(id)).status, 409);
  assert.equal(
    (await post(uuid(), {
      respond: () => {
        throw Error();
      },
    })).status,
    503,
  );
  assert.deepEqual((await rows()).map((r) => r.state).sort(), ['settled', 'uncertain']);
  console.log('HTTP → real ledger → mock → settlement OK');

  // P1-3-FIX: manual orphan recovery. Owner connection only, one named row, full charge kept.
  const quarantine = (c, ref = 'incident-WAI-0001') =>
    sql`select werkstatt_ai_private.quarantine_reserved(${c.company},${c.user},${c.id},${ref}) as state`;
  const age = (c) =>
    sql`update werkstatt_ai_private.request set created_at=created_at-interval '16 minutes' where request_id=${c.id}`;
  const charged = async () =>
    (await sql`select period::text,company_id,sum(coalesce(actual,reserved))::int as cost,count(*)::int as turns
      from werkstatt_ai_private.request group by 1,2 order by 1,2`).map((r) => ({ ...r }));
  await reset();
  await sql`truncate werkstatt_ai_private.throttle`;
  const orphanA = ctx(), orphanB = ctx();
  assert.equal((await reserve(orphanA)).state, 'new');
  assert.equal((await reserve(orphanB)).state, 'new');
  assert.equal((await reserve(ctx())).code, 'LIMIT', 'two orphans block the user');
  await assert.rejects(quarantine(orphanA), (e) => e.code === 'P0002', 'young reservation is never touched');
  await age(orphanA);
  for (const ref of [null, '', 'short', 'Kunde Max Mustermann', 'x'.repeat(81)]) {
    await assert.rejects(quarantine(orphanA, ref), (e) => e.code === '22023');
  }
  for (const role of ['wai_rpc_owner', 'authenticated', 'service_role', 'anon']) {
    await assert.rejects(
      sql.begin(async (tx) => {
        await tx.unsafe('set local role ' + role);
        await tx`select werkstatt_ai_private.quarantine_reserved(${orphanA.company},${orphanA.user},${orphanA.id},'incident-WAI-0001')`;
      }),
      (e) => e.code === '42501',
      role,
    );
  }
  await assert.rejects(
    restricted`select werkstatt_ai_private.quarantine_reserved(${orphanA.company},${orphanA.user},${orphanA.id},'incident-WAI-0001')`,
    (e) => e.code === '42501',
  );
  const before = await charged(), quotaBefore = (await db.access(orphanA)).quota;
  assert.equal((await quarantine(orphanA))[0].state, 'uncertain');
  assert.deepEqual(await charged(), before, 'full lease still charged, same period and workshop');
  assert.deepEqual((await db.access(orphanA)).quota, quotaBefore);
  assert.equal((await db.access(orphanA)).state, 'uncertain');
  const [kept] =
    await sql`select actual,reserved,recovery_ref from werkstatt_ai_private.request where request_id=${orphanA.id}`;
  assert.deepEqual({ ...kept }, { actual: null, reserved: 2640, recovery_ref: 'incident-WAI-0001' });
  assert.deepEqual(await reserve(orphanA), { code: 'DUPLICATE' }, 'no replay of the same request');
  assert.equal((await db.access(orphanA, { ...lease, fingerprint: 'c'.repeat(64) })).code, 'CONFLICT');
  assert.equal(await db.settle(orphanA, 0), undefined, 'late settlement cannot release the charge');
  assert.equal(await db.settle(orphanA, null), undefined);
  await assert.rejects(quarantine(orphanA), (e) => e.code === 'P0002', 'only once');
  assert.deepEqual(await charged(), before);
  assert.equal((await reserve(ctx())).state, 'new', 'one slot freed, nothing else');
  assert.equal((await reserve(ctx())).code, 'LIMIT');
  const done = ctx('b', people[2]);
  assert.equal((await reserve(done)).state, 'new');
  assert.equal(await db.settle(done, 40), 'settled');
  await age(done);
  await assert.rejects(quarantine(done), (e) => e.code === 'P0002', 'settled rows untouched');
  // Race with a late worker: exactly one transition wins, the charge is never lowered by recovery.
  await reset();
  let settledWins = 0, quarantineWins = 0;
  for (let i = 0; i < 30; i++) {
    const c = ctx('a', people[10 + i]);
    assert.equal((await reserve(c)).state, 'new');
    await age(c);
    // Same row, both queued on its lock; the stagger lets each side win some rounds.
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const [s, q] = await Promise.allSettled([
      db.settle(c, 7),
      pause(i % 3 === 0 ? 0 : i % 3 === 1 ? 3 : 25).then(() => quarantine(c)),
    ]);
    const [row] = await sql`select state,actual from werkstatt_ai_private.request where request_id=${c.id}`;
    if (s.value === 'settled') {
      settledWins++;
      assert.equal(q.status, 'rejected');
      assert.deepEqual({ ...row }, { state: 'settled', actual: 7 });
    } else {
      quarantineWins++;
      assert.equal(s.value, undefined);
      assert.equal(q.status, 'fulfilled');
      assert.deepEqual({ ...row }, { state: 'uncertain', actual: null });
    }
  }
  assert.equal(settledWins + quarantineWins, 30);
  // Deterministic both orders: hold the row lock, queue one side first (seen waiting), then the other.
  const holder = postgres({
    host,
    user: 'supabase_admin',
    database: 'postgres',
    port: 5432,
    max: 1,
    onnotice: () => {},
  });
  const waiters = async (n) => {
    for (let i = 0;; i++) {
      const [w] = await sql`select count(*)::int as n from pg_stat_activity
        where wait_event_type='Lock' and (query like '%quarantine_reserved%' or query like '%wai_mock_v1%')`;
      if (w.n >= n) return;
      assert.ok(i < 400, 'not queued on the row lock');
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  try {
    for (const first of ['settle', 'quarantine']) {
      const c = ctx('a', people[50 + (first === 'settle' ? 0 : 1)]);
      assert.equal((await reserve(c)).state, 'new');
      await age(c);
      let s, q;
      await holder.begin(async (tx) => {
        await tx`select 1 from werkstatt_ai_private.request where request_id=${c.id} for update`;
        if (first === 'settle') {
          s = db.settle(c, 7);
          await waiters(1);
          q = quarantine(c).then(() => 'ok', (e) => e.code);
        } else {
          q = quarantine(c).then(() => 'ok', (e) => e.code);
          await waiters(1);
          s = db.settle(c, 7);
        }
        await waiters(2);
      });
      const [sv, qv] = await Promise.all([s, q]);
      const [row] = await sql`select state,actual from werkstatt_ai_private.request where request_id=${c.id}`;
      if (first === 'settle') {
        assert.deepEqual([sv, qv, row.state, row.actual], ['settled', 'P0002', 'settled', 7]);
      } else {
        assert.deepEqual([sv, qv, row.state, row.actual], [undefined, 'ok', 'uncertain', null]);
      }
    }
  } finally {
    await holder.end();
  }
  // An orphan from the previous month stays charged in that month only.
  await reset();
  const prev = ctx();
  await reserve(prev);
  await sql`insert into werkstatt_ai_private.budget select scope,period-interval '1 month',cap,turn_cap,enabled
    from werkstatt_ai_private.budget on conflict do nothing`;
  await sql`update werkstatt_ai_private.request set period=period-interval '1 month' where request_id=${prev.id}`;
  await age(prev);
  const prevBefore = await charged();
  await quarantine(prev);
  assert.deepEqual(await charged(), prevBefore);
  assert.equal((await db.access(prev)).quota.used, 0, 'current month unaffected');
  // A worker still alive after recovery: no second dispatch, no settlement, charge kept.
  await reset();
  const liveId = uuid();
  let dispatched = 0;
  const live = await post(liveId, {
    respond: async () => {
      dispatched++;
      await sql`update werkstatt_ai_private.request set created_at=created_at-interval '16 minutes' where request_id=${liveId}`;
      await quarantine({ company: 'a', user: actor, id: liveId });
      const out = {
        type: 'function_call',
        name: 'general_chat',
        call_id: 'local',
        arguments: '{"language":"de"}',
      };
      return { status: 'completed', output: [out], usage: { input_tokens: 10, output_tokens: 10 } };
    },
  });
  assert.equal(live.status, 503);
  assert.equal(dispatched, 1);
  const [after] =
    await sql`select state,actual,reserved from werkstatt_ai_private.request where request_id=${liveId}`;
  assert.equal(after.state, 'uncertain');
  assert.equal(after.actual, null);
  assert.ok(after.reserved > 0);
  assert.equal((await post(liveId)).status, 409);
  assert.equal(dispatched, 1);
  console.log(
    'orphan recovery: owner-only, evidence ref, full charge kept, no replay/dispatch, lock-ordered both ways, staggered race',
    settledWins,
    '/',
    quarantineWins,
    'OK',
  );
  await reset();
  await sql`truncate werkstatt_ai_private.throttle`;
  await testProof({ sql, invoke, secret, actor, ctx, lease, rows, db });
  await reset();
  await testLimits({ sql, restricted, db, reserve, ctx, actor, people, rows, uuid });
  await reset();
  await testInvariants({ host, sql, setup, restricted, db, invoke, secret, lease, reserve, ctx, actor, people });
  await reset();
  await testEntry({ invoke, secret }, actor, rows);
  // 0032: the web search has its own price, only for its model, and only the exact amount.
  await reset();
  const web = { ...lease, model: 'gpt-6.1-terra', tariff: 'web-2026-12-23-v1', amount: 150000 };
  await sql`update werkstatt_ai_private.budget set cap=200000`;
  for (const bad of [{ ...web, amount: 149999 }, { ...web, amount: 26384 }, { ...web, model: 'gpt-6-luna' }, { ...web, tariff: 'x' }, { ...web, tariff: lease.tariff }]) {
    await assert.rejects(db.access(ctx(), bad), /UNAVAILABLE/);
  }
  const paid = ctx();
  assert.equal((await db.access(paid, web)).state, 'new');
  assert.equal((await db.access(ctx(), web)).code, 'LIMIT');
  assert.equal(await db.settle(paid, 58000), 'settled');
  assert.equal((await db.access(ctx(), { ...lease })).state, 'new');
  assert.equal((await rows()).find((r) => r.request_id === paid.id).actual, 58000);
  // 0034: conversation and dictation, each only with its model and amount.
  await sql`truncate werkstatt_ai_private.request`;
  await sql`update werkstatt_ai_private.budget set cap=700000`;
  const talk = { ...lease, model: 'gpt-live-1.2', tariff: 'voice-2026-12-23-v1', amount: 600000 };
  const words = { ...lease, model: 'gpt-transcribe', tariff: 'dictation-2026-12-23-v1', amount: 10000 };
  for (const bad of [{ ...talk, amount: 10000 }, { ...talk, model: 'gpt-transcribe' }, { ...words, amount: 600000 }, { ...words, tariff: lease.tariff }]) {
    await assert.rejects(db.access(ctx(), bad), /UNAVAILABLE/);
  }
  const phone = ctx();
  assert.equal((await db.access(phone, talk)).state, 'new');
  assert.equal((await db.access(ctx(), words)).state, 'new');
  assert.equal(await db.settle(phone, 145000), 'settled');
  console.log('0032 web search and 0034 voice: own reservation, exact amount, own model, budget limit OK');
  // 0036: the package counts wishes and minutes, refuses at its end, and only what costs something counts.
  {
    const work = 'werkstatt_ai_private';
    const fresh = async (plan, over = {}) => {
      await sql`truncate werkstatt_ai_private.request`;
      await sql`truncate werkstatt_ai_private.package`;
      await sql`insert into werkstatt_ai_private.package ${sql({ company_id: 'a', plan, starts: new Date(Date.now() - 864e5), ends: new Date(Date.now() + 864e5), cap: 1000000000, staff: true, ...over })}`;
    };
    const fill = (n, tariff, actual, seconds = null) =>
      sql`insert into werkstatt_ai_private.request(company_id,actor,request_id,fingerprint,period,model,tariff,reserved,actual,seconds,state,created_at,finished_at)
        select 'a',${actor},gen_random_uuid(),${lease.fingerprint},period,'gpt-6.1-terra',${tariff},150000,${actual},${seconds},'settled',now()-interval '2 hours',now()-interval '1 hour'
        from werkstatt_ai_private.budget, generate_series(1,${n}) where scope='a' limit ${n}`;
    const state = async () => (await sql`select werkstatt_ai_private.package_state('a') as s`)[0].s;
    await sql`update werkstatt_ai_private.budget set cap=50000000`;
    const [caps] = await sql`select min(turn_cap) as n from werkstatt_ai_private.budget`;
    await sql`update werkstatt_ai_private.budget set turn_cap=1900`;
    const photo = { ...web, photo: true };
    const next = (parent, over = {}) => ({ ...web, tariff: 'step-2026-12-23-v1', parent: parent?.id, ...over });
    const older = () => sql`update werkstatt_ai_private.request set created_at=created_at-interval '2 minutes'`;
    await fresh('text');
    await fill(299, 'web-2026-12-23-v1', 100);
    await fill(5, 'web-2026-12-23-v1', 0);
    await fill(50, 'step-2026-12-23-v1', 100);
    assert.deepEqual([(await state()).requests, (await state()).request_limit], [299, 300]);
    for (const no of [photo, talk, words]) assert.equal((await db.access(ctx(), no)).code, 'PACKAGE_MISSING');
    const pair = [ctx(), ctx()], race = await Promise.all(pair.map((c) => db.access(c, web)));
    const wish = pair[race.findIndex((r) => r.state === 'new')];
    assert.deepEqual(race.map((r) => r.code ?? r.state).sort(), ['PACKAGE_FULL', 'new'], 'the last request goes to one of two');
    assert.equal((await db.access(ctx(), next(wish))).state, 'new', 'a begun wish may be finished');
    await sql`update werkstatt_ai_private.package set extra_requests=100`;
    await sql`update werkstatt_ai_private.request set state='settled',actual=1 where state='reserved'`;
    await sql`update werkstatt_ai_private.request set created_at=created_at-interval '5 minutes'`;
    assert.equal((await db.access(ctx(), web)).state, 'new');
    await fresh('pro');
    assert.equal((await db.access(ctx(), photo)).state, 'new');
    assert.equal((await db.access(ctx(), talk)).code, 'PACKAGE_MISSING');
    await fresh('live');
    await fill(29, 'voice-2026-12-23-v1', 100, 600);
    const call = ctx(), got = await db.access(call, talk);
    assert.deepEqual([got.state, got.seconds], ['new', 600]);
    // Reported longer than the server saw: only the real time counts.
    assert.equal(await db.settle(call, 1000, 500), 'settled');
    assert.ok((await state()).seconds <= 17400 + 5);
    // 0037: a page that reports too little is corrected by the clock of the server, also in money.
    await fresh('live');
    const liar = ctx();
    assert.equal((await db.access(liar, talk)).state, 'new');
    assert.equal((await state()).seconds, 600, 'a running call holds its minutes');
    await sql`update werkstatt_ai_private.request set created_at=now()-interval '300 seconds' where request_id=${liar.id}`;
    assert.equal(await db.settle(liar, 12500, 0), 'settled');
    const told = (await rows()).find((r) => r.request_id === liar.id);
    assert.ok(told.seconds >= 295 && told.seconds <= 300 && told.actual >= 245000 + 30000 && told.actual <= 285000, JSON.stringify(told));
    // Two calls at once cannot share the last minutes.
    await fresh('live');
    await fill(28, 'voice-2026-12-23-v1', 100, 600);
    await fill(1, 'voice-2026-12-23-v1', 100, 540);
    const both = await Promise.all([db.access(ctx(), talk), db.access(ctx(), talk)]);
    const lengths = both.map((r) => r.seconds ?? 0).sort((a, b) => a - b);
    assert.ok(lengths[0] + lengths[1] <= 660, 'together never more than what is left: ' + lengths);
    await fresh('live');
    await fill(29, 'voice-2026-12-23-v1', 100, 600);
    await fill(1, 'voice-2026-12-23-v1', 100, 480);
    const last = ctx(), short = await db.access(last, talk);
    assert.ok(short.seconds > 60 && short.seconds <= 120, 'a call never gets more than what is left');
    await db.settle(last, 0, 0);
    await fill(1, 'voice-2026-12-23-v1', 100, 70);
    assert.equal((await db.access(ctx(), talk)).code, 'PACKAGE_MINUTES');
    assert.equal((await db.access(ctx(), web)).state, 'new', 'without minutes the questions go on');
    await fresh('live', { starts: new Date(Date.now() - 9e8), ends: new Date(Date.now() - 1000) });
    assert.equal((await db.access(ctx(), web)).code, 'PACKAGE_EXPIRED');
    const read = (user, company) =>
      sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true), set_config('request.jwt.claim.sub', ${user}, true)`;
        await tx`set local role authenticated`;
        return (await tx`select public.maxi_package(${company}) as s`)[0].s;
      });
    // 0037: steps need a paid, recent wish of the same person and end after ten.
    await fresh('pro');
    const first = ctx(), foreign = { ...ctx(), id: crypto.randomUUID() };
    assert.equal((await db.access(first, web)).state, 'new');
    for (const wrong of [undefined, foreign]) assert.equal((await db.access(ctx(), next(wrong))).code, 'LIMIT');
    await db.settle(first, 24000);
    for (let i = 0; i < 10; i++) {
      const c = ctx();
      assert.equal((await db.access(c, next(first))).state, 'new', 'step ' + i);
      await db.settle(c, 180000);
      if (i === 4) await older();
    }
    assert.equal((await db.access(ctx(), next(first))).code, 'LIMIT', 'the eleventh step');
    assert.equal((await state()).cost, 1824000, 'more than the reservation is recorded');
    assert.equal((await state()).requests, 1);
    await older();
    const free = ctx();
    await db.access(free, web);
    await db.settle(free, 0);
    assert.equal((await db.access(ctx(), next(free))).code, 'LIMIT', 'a wish that failed has no steps');
    // Money of the package month.
    await fresh('pro', { cap: 200000 });
    const costly = ctx();
    assert.equal((await db.access(costly, web)).state, 'new');
    assert.equal((await db.access(ctx(), web)).code, 'PACKAGE_FULL');
    await db.settle(costly, 60000);
    assert.equal((await db.access(ctx(), web)).code, 'PACKAGE_FULL');
    // Signs of life, hanging up and settling what nobody ended (0043: settled on proof of the provider only).
    await sql.unsafe(`create schema if not exists net;
      create table if not exists net._http_response(id bigint primary key, status_code integer, content text);
      create table if not exists net.asked(id bigserial primary key, body jsonb);
      create or replace function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as 'insert into net.asked(body) values(body) returning id';
      insert into werkstatt_ai_private.reaper(url, public_key) values ('https://${'a'.repeat(20)}.supabase.co/functions/v1/maxi-voice', '${'k'.repeat(30)}') on conflict do nothing;
      truncate net.asked, net._http_response, werkstatt_ai_private.reaper_ask, werkstatt_ai_private.reaper_open`);
    const reap = async () => (await sql`select werkstatt_ai_private.reap() as r`)[0].r;
    const answer = (status, ended) => sql`insert into net._http_response(id, status_code, content) select id, ${status}, ${JSON.stringify({ ended })} from werkstatt_ai_private.reaper_ask on conflict do nothing`;
    const age = (c, seconds) => sql`update werkstatt_ai_private.request set created_at=created_at-make_interval(secs=>${seconds}),beat_at=beat_at-make_interval(secs=>${seconds}) where request_id=${c.id}`;
    const row = async (c) => (await rows()).find((r) => r.request_id === c.id);
    await fresh('live');
    const quiet = ctx(), dead = ctx(), over = ctx();
    await db.access(quiet, talk);
    assert.equal(await db.beat(quiet, 'live_abc'), 'reserved');
    assert.equal(await db.beat(ctx()), undefined, 'an unknown call has no life');
    assert.ok((await row(quiet)).live_id === 'live_abc' && (await row(quiet)).beat_at, 'B10: registering is the first sign of life');
    await age(quiet, 90);
    assert.deepEqual(await reap(), { asked: 0, proven: 0, settled: 0, unproven: 0, stuck: 0 });
    await age(quiet, 20);
    assert.deepEqual(await reap(), { asked: 1, proven: 0, settled: 0, unproven: 0, stuck: 0 }, 'asked, not settled without proof');
    const [{ body: asked }] = await sql`select body from net.asked`;
    assert.deepEqual([asked.action, JSON.parse(asked.p_body).ids, /^[a-f0-9]{64}$/.test(asked.p_mac)], ['hangup', ['live_abc'], true]);
    await answer(503, []);
    assert.deepEqual(await reap(), { asked: 1, proven: 0, settled: 0, unproven: 0, stuck: 0 }, 'B02: an error of the provider proves nothing, asked again');
    await answer(200, ['live_abc', 'unknown']);
    assert.deepEqual(await reap(), { asked: 0, proven: 1, settled: 1, unproven: 0, stuck: 0 });
    assert.ok(Math.abs((await row(quiet)).seconds - 45) <= 2 && (await row(quiet)).state === 'settled' && (await row(quiet)).hung_at, 'B10: a page that vanished at once pays the opening, not ten minutes');
    assert.equal(await db.beat(quiet), undefined, 'the page hears that the call is over');
    // Longer than granted while the page is still there: asked when the time is over, charged with the granted time.
    await fresh('live');
    await db.access(over, talk);
    await db.beat(over, 'live_over');
    await age(over, 601);
    assert.equal(await db.beat(over), 'reserved');
    assert.equal((await reap()).asked, 1, 'B11: asked as soon as the granted time is over');
    await answer(200, ['live_over']);
    await reap();
    assert.deepEqual([(await row(over)).seconds, (await row(over)).actual, (await row(over)).state], [600, 575000, 'settled']);
    // The provider never confirms: 15 minutes later settled anyway and noted for the operator.
    await fresh('live');
    await db.access(dead, talk);
    await db.beat(dead, 'live_dead');
    await age(dead, 60);
    assert.equal(await db.beat(dead), 'reserved');
    await age(dead, 110);
    assert.equal((await reap()).asked, 1);
    await age(dead, 14 * 60);
    assert.equal((await reap()).settled, 0);
    await age(dead, 60);
    const late = await reap();
    assert.deepEqual([late.unproven, late.settled, (await sql`select live_id from werkstatt_ai_private.reaper_open`).map((r) => r.live_id)], [1, 1, ['live_dead']]);
    assert.ok(Math.abs((await row(dead)).seconds - 105) <= 2, 'charged until the last sign of life');
    // 0046 (review A3, C02): the money is settled, the question is not: asked on until the provider confirms.
    await answer(503, []);
    assert.deepEqual([(await reap()).asked, (await reap()).asked], [1, 1], 'asked on after the settlement');
    await answer(200, ['live_dead']);
    await reap();
    assert.deepEqual([(await reap()).asked, (await sql`select count(*)::int as n from werkstatt_ai_private.reaper_open`)[0].n, !!(await row(dead)).hung_at, (await row(dead)).state], [0, 0, true, 'settled']);
    // B03: every overdue conversation is asked for, 20 per message.
    await fresh('live');
    await sql`truncate net.asked`;
    const many = Array.from({ length: 21 }, () => ctx());
    await sql`insert into werkstatt_ai_private.request(company_id,actor,request_id,fingerprint,period,model,tariff,reserved,seconds,state,created_at,live_id,beat_at)
      select 'a',${actor},id::uuid,${lease.fingerprint},(select period from werkstatt_ai_private.budget where scope='a' order by period desc limit 1),'gpt-live-1.2','voice-2026-12-23-v1',600000,600,'reserved',now()-interval '200 seconds','live_'||left(id,8),now()-interval '200 seconds'
      from unnest(${many.map((c) => c.id)}::text[]) id`;
    assert.equal((await reap()).asked, 21);
    assert.deepEqual((await sql`select body from net.asked order by id`).map((r) => JSON.parse(r.body.p_body).ids.length), [20, 1]);
    await answer(200, many.map((c) => 'live_' + c.id.slice(0, 8)));
    assert.deepEqual([(await reap()).settled, (await rows()).filter((r) => r.state === 'reserved').length], [21, 0]);
    // B26: a reservation that nobody closed stays charged in full after 15 minutes.
    await fresh('live');
    const lostStep = ctx(), nameless = ctx();
    await db.access(lostStep, web);
    await db.access(nameless, talk);
    assert.equal((await reap()).stuck, 0);
    await sql`update werkstatt_ai_private.request set created_at=created_at-interval '16 minutes'`;
    assert.equal((await reap()).stuck, 2);
    assert.deepEqual([(await row(lostStep)).actual, (await row(lostStep)).state, (await row(nameless)).seconds, (await row(nameless)).actual], [150000, 'settled', 15, 600000]);
    // B14: a conversation never gets more time than the package still runs.
    await fresh('live');
    await sql`update werkstatt_ai_private.package set ends=clock_timestamp()+interval '90 seconds' where company_id='a' and clock_timestamp()>=starts and clock_timestamp()<ends`;
    const brief = await db.access(ctx(), talk);
    assert.ok(brief.state === 'new' && brief.seconds >= 80 && brief.seconds <= 90, 'B14: ' + JSON.stringify(brief));
    // 0048 (review A4, D09): the page reports the end late: never more seconds than were granted.
    await fresh('live');
    await sql`update werkstatt_ai_private.package set ends=clock_timestamp()+interval '90 seconds' where company_id='a' and clock_timestamp()>=starts and clock_timestamp()<ends`;
    const lateEnd = ctx(), granted = (await db.access(lateEnd, talk)).seconds;
    await sql`update werkstatt_ai_private.request set created_at=now()-interval '200 seconds' where request_id=${lateEnd.id}`;
    await db.settle(lateEnd, 500000, 200);
    assert.ok(granted <= 90 && (await row(lateEnd)).seconds === granted, 'D09: ' + granted + ' granted, ' + (await row(lateEnd)).seconds + ' charged');
    // B12: the page corrects the clock of the server by five seconds at most.
    await fresh('live');
    const liar2 = ctx();
    await db.access(liar2, talk);
    await sql`update werkstatt_ai_private.request set created_at=now()-interval '300 seconds' where request_id=${liar2.id}`;
    await db.settle(liar2, 12500, 0);
    assert.ok((await row(liar2)).seconds >= 295 && (await row(liar2)).seconds <= 300);
    // B15/B16: the money limit is the package plus all extras, also after an upgrade and a downgrade; a test package keeps its own.
    await fresh('text');
    const cap = async (...a) => (await sql`select werkstatt_ai_private.package_change('a',${a[0] ?? null},${a[1] ?? 0},${a[2] ?? 0}) as r`)[0].r.cap;
    assert.deepEqual([await cap(null, 100), await cap('pro'), await cap('live', 0, 10), await cap('text')], [17500000, 26500000, 53500000, 18500000]);
    await sql`update werkstatt_ai_private.package set test=true, cap=100000000 where company_id='a'`;
    assert.equal(await cap('pro', 10), 100000000);
    // Opening, following, changing. The staff switch.
    await fresh('text');
    await sql`truncate werkstatt_ai_private.package`;
    const open = async (...a) => (await sql`select werkstatt_ai_private.package_open('a',${a[0]},${actor},${a[1] ?? 1},${a[2] ?? null}) as r`)[0].r;
    const one = await open('text', 2), two = await open('pro');
    assert.equal(Date.parse(two.from), Date.parse(one.to), 'a renewal starts when the running time ends');
    assert.deepEqual([(await state()).plan, (await sql`select count(*)::int as n from werkstatt_ai_private.package`)[0].n], ['text', 3]);
    await assert.rejects(open('pro', 1, new Date(Date.now() + 5 * 864e5)), /already has a package/);
    await assert.rejects(open('gold'), /plan text/);
    const months = await sql`select period from werkstatt_ai_private.budget where scope='a' and period>=${new Date(one.from)}::date`;
    assert.ok(months.length >= 3 && one.platform_budget_missing.length >= 2, 'budgets of all months, the missing platform limit is told');
    await fill(0, 'web-2026-12-23-v1', 100);
    await sql`update werkstatt_ai_private.package set starts=now()-interval '1 day' where plan='text' and starts<=now()`;
    await fill(299, 'web-2026-12-23-v1', 100);
    const [{ r: bigger }] = await sql`select werkstatt_ai_private.package_change('a','live',50,10) as r`;
    assert.deepEqual([bigger.plan, bigger.requests, bigger.request_limit, bigger.second_limit, bigger.cap], ['live', 299, 650, 18600, 48000000 + 2250000 + 1000000]);
    const role = (await sql`select role from public.company_memberships where company_id='a' and user_id=${actor}`)[0].role;
    await sql`update public.company_memberships set role='mechanic' where company_id='a' and user_id=${actor}`;
    assert.equal((await db.access(ctx(), web)).code, 'DENIED', 'staff only when the package says so');
    await sql`select werkstatt_ai_private.package_change('a',null,0,0,true)`;
    assert.equal((await db.access(ctx(), web)).state, 'new');
    await sql`update public.company_memberships set role=${role} where company_id='a' and user_id=${actor}`;
    const page = await read(actor, 'a');
    assert.deepEqual([page.full, 'cost' in page, 'cap' in page], [false, false, false]);
    await fresh('live');
    const [{ r: tidied }] = await sql`select werkstatt_ai_private.tidy() as r`;
    assert.ok('log' in tidied && 'report' in tidied && 'reserved_stuck' in tidied);
    console.log('0037 guard and 0043 proof: server clock, held minutes, steps, money, signs of life, hangup proof, stuck reservations, package end, limits, renewal, change, staff OK');
    assert.deepEqual([(await read(actor, 'a')).plan, await read(crypto.randomUUID(), 'a'), await read(actor, 'zz')], ['live', null, null]);
    await assert.rejects(sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx.unsafe('select * from ' + work + '.package');
    }), /permission denied/);
    // 0050: the owner's switch on the page Werkstätten. Workshop b, put back as it was afterwards.
    {
      const own = async (action, company = null, plan = null, months = 0, staff = null, cap = null) =>
        (await sql`select public.maxi_owner(${actor}::uuid,${action}::text,${company}::text,${plan}::text,${months}::integer,${staff}::boolean,${cap}::bigint) as r`)[0].r;
      const rows = async () => await sql`select plan, cap::float8 as cap, test, staff from werkstatt_ai_private.package where company_id='b' order by starts`;
      const ent = async () => (await sql`select active, reason from werkstatt_ai_private.entitlement where company_id='b'`)[0];
      const keptE = await sql`select * from werkstatt_ai_private.entitlement where company_id='b'`;
      const keptB = await sql`select scope, period::text as period, cap::text as cap, turn_cap, enabled from werkstatt_ai_private.budget where scope='b'`;
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [r] = await sql`select has_function_privilege(${role},'public.maxi_owner(uuid,text,text,text,integer,boolean,bigint)','execute') as f`;
        assert.equal(r.f, role === 'service_role', 'maxi_owner: ' + role);
      }
      await assert.rejects(own('state'), /platform owner only/);
      await sql`insert into public.company_memberships(company_id,user_id,role) values('de',${actor},'developer')`;
      await sql`truncate werkstatt_ai_private.package`;
      await sql`delete from werkstatt_ai_private.entitlement where company_id='b'`;
      await sql`delete from werkstatt_ai_private.budget where scope='b'`;
      assert.deepEqual(await own('state'), {});
      // A package row written by hand has no permission and no budget: saving it once completes it, the limit stays.
      await sql`insert into werkstatt_ai_private.package ${sql({ company_id: 'b', plan: 'live', starts: new Date(Date.now() - 1000), ends: new Date(Date.now() + 7 * 864e5), cap: 5000000, test: true })}`;
      const fixed = await own('open', 'b');
      assert.deepEqual([fixed.state.plan, fixed.state.cap, fixed.state.open, (await ent()).active], ['live', 5000000, true, true]);
      const month = await sql`select cap::float8 as cap, enabled from werkstatt_ai_private.budget where scope='b'`;
      assert.ok(month.length >= 1 && month.every((m) => m.enabled && m.cap >= 10000000), 'budget of the month');
      // Another package at once, with the staff, back to the limit of the package.
      const pro = await own('open', 'b', 'pro', 0, true, 0);
      assert.deepEqual([pro.state.plan, pro.state.cap, pro.state.staff], ['pro', 22000000, true]);
      // Two more months follow the running one; a test limit holds for all of them.
      await own('open', 'b', null, 2);
      assert.deepEqual([(await rows()).length, (await own('state')).b.months, (await own('state')).b.test], [3, 3, false]);
      await own('open', 'b', 'live', 0, null, 3000000);
      assert.deepEqual((await rows()).map((x) => [x.plan, x.cap, x.test, x.staff]), Array(3).fill(['live', 3000000, true, true]));
      // Stop: the running month ends now, the coming ones go, the permission rests.
      const off = await own('stop', 'b');
      assert.deepEqual([off.stopped, off.state.open, (await rows()).length, { ...(await ent()) }], [true, false, 1, { active: false, reason: 'suspend' }]);
      await assert.rejects(own('open', 'b'), /needs a plan/);
      const again = await own('open', 'b', 'text', 1);
      assert.deepEqual([again.state.plan, again.state.open, again.state.cap, (await ent()).active], ['text', true, 13000000, true]);
      await assert.rejects(own('open', 'zz', 'text', 1), /no such workshop/);
      await assert.rejects(own('open', 'b', 'gold', 1), /plan text/);
      await assert.rejects(own('open', 'b', null, 0, null, 5), /test limit/);
      await assert.rejects(own('erase', 'b'), /action open or stop/);
      await sql`delete from public.company_memberships where company_id='de' and user_id=${actor}`;
      await sql`delete from werkstatt_ai_private.entitlement where company_id='b'`;
      await sql`delete from werkstatt_ai_private.budget where scope='b'`;
      if (keptE.length) await sql`insert into werkstatt_ai_private.entitlement ${sql(keptE)}`;
      if (keptB.length) await sql`insert into werkstatt_ai_private.budget ${sql(keptB)}`;
      console.log('0050 owner switch: repair of a hand-written row, change, further months, test limit, stop, new start, owner only OK');
    }
    await sql`truncate werkstatt_ai_private.package`;
    await sql`truncate werkstatt_ai_private.request`;
    await sql`update werkstatt_ai_private.budget set turn_cap=${caps.n}`;
    console.log('0036 packages: requests, photos, minutes, extras, last one of a race, expiry, members only OK');
  }
  // 0033: the notes are a list of limited size.
  await sql`insert into public.repairs(company_id,maxi_diagnosen) values('a','[{"codes":["P0171"]}]')`;
  await assert.rejects(sql`insert into public.repairs(company_id,maxi_diagnosen) values('a','{}')`, (e) => e.code === '23514');
  await sql`delete from public.repairs where company_id='a' and maxi_diagnosen<>'[]'`;
  // 0041: reading papers has a monthly limit per workshop, the same picture counts once, the trial keeps its five.
  {
    const scan = async (user, hash) => (await sql`select public.consume_ocr(${user}, ${hash}) as v`)[0].v;
    const role = (await sql`select role from public.company_memberships where company_id='a' and user_id=${actor}`)[0].role;
    const plans = await sql`select company_id, plan, trial_ends_at from public.workshop_access`;
    await sql`truncate public.workshop_ocr_images`;
    await sql`update public.company_memberships set role='manager' where user_id=${actor}`;
    await sql`update public.workshop_access set plan='active'`;
    assert.deepEqual([await scan(actor, 'h1'), await scan(actor, 'h1'), await scan(actor, 'h2')], ['ok', 'ok', 'ok']);
    // 0047: the same picture five times a month at most; the open workshop pays, a foreign one is not accepted.
    {
      const [{ company_id: own }] = await sql`select company_id from public.workshop_ocr_images limit 1`;
      const at = async (company, hash) => (await sql`select public.consume_ocr(${actor}, ${hash}, ${company}) as v`)[0].v;
      assert.deepEqual([await scan(actor, 'h1'), await scan(actor, 'h1'), await scan(actor, 'h1'), await scan(actor, 'h1')], ['ok', 'ok', 'ok', 'repeat_limit'], 'B19');
      await sql`delete from public.workshop_ocr_images where image_hash='h1'`;
      await scan(actor, 'h1');
      const mine = (await sql`select company_id from public.company_memberships where user_id=${actor} and active order by company_id`).map((r) => r.company_id);
      const other = mine.find((c) => c !== own);
      if (other) {
        await sql`update public.company_memberships set role='manager' where user_id=${actor}`;
        assert.equal(await at(other, 'w1'), 'ok');
        assert.equal((await sql`select company_id from public.workshop_ocr_images where image_hash='w1'`)[0].company_id, other, 'B06: counted for the open workshop');
        await sql`delete from public.workshop_ocr_images where image_hash='w1'`;
      }
      // 0048 (review A4, D12): a named workshop the person does not belong to: refused, nothing counted anywhere.
      assert.equal(await at('not-mine', 'w2'), 'denied');
      assert.equal((await sql`select count(*)::int as n from public.workshop_ocr_images where image_hash='w2'`)[0].n, 0);
    }
    const home = (await sql`select company_id from public.workshop_ocr_images limit 1`)[0].company_id;
    assert.equal((await sql`select count(*)::int as n from public.workshop_ocr_images`)[0].n, 2);
    await sql`insert into public.workshop_ocr_images(company_id,image_hash) select ${home}, 'x'||i from generate_series(1,298) i`;
    await sql`update public.workshop_ocr_images set created_at=now()-interval '200 days' where image_hash='x1'`;
    assert.equal(await scan(actor, 'h3'), 'ok', 'an old picture does not count for this month');
    const others = (await sql`select count(*)::int as n from public.company_memberships m left join public.workshop_access a using (company_id) where m.user_id=${actor} and m.active and m.company_id<>${home} and (a.plan is null or a.plan='active')`)[0].n;
    if (!others) assert.equal(await scan(actor, 'h4'), 'month_limit');
    assert.equal(await scan(actor, 'h2'), 'ok', 'a picture read before stays readable');
    // 0045: at 299, ten different pictures at the same moment: exactly one more is counted.
    if (!others) {
      await sql`delete from public.workshop_ocr_images where company_id=${home} and image_hash='h3'`;
      const race = await Promise.all(Array.from({ length: 10 }, (_, i) => scan(actor, 'race' + i)));
      assert.deepEqual([race.filter((v) => v === 'ok').length, race.filter((v) => v === 'month_limit').length], [1, 9], 'B17: ' + race.join());
    }
    assert.equal((await sql`select count(*)::int as n from public.workshop_ocr_images where image_hash='x1'`)[0].n, 0, 'old rows are removed');
    await sql`update public.company_memberships set role='developer' where user_id=${actor} and company_id=${home}`;
    assert.equal(await scan(actor, 'h5'), 'ok', 'the platform owner is not counted');
    assert.equal(await scan(crypto.randomUUID(), 'h6'), 'denied');
    await sql`truncate public.workshop_ocr_images`;
    for (const p of plans) await sql`update public.workshop_access set plan=${p.plan}, trial_ends_at=${p.trial_ends_at} where company_id=${p.company_id}`;
    await sql`update public.company_memberships set role=${role} where user_id=${actor}`;
    console.log('0041 OCR fair use: 300 per month, same picture once, old rows removed, owner free, strangers denied OK');
  }
  // 0039: documents of the account. Members by their role, nobody else, the server's clock, no hard delete.
  {
    const as = (user, work) =>
      sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true), set_config('request.jwt.claim.sub', ${user}, true)`;
        await tx`set local role authenticated`;
        return work(tx);
      });
    const put = (user, kind, id, data, company = 'a') => as(user, (tx) => tx`insert into public.workshop_docs(company_id,kind,id,data,updated_at) values(${company},${kind},${id},${tx.json(data)},'2000-01-01')
      on conflict (company_id,kind,id) do update set data=excluded.data,deleted=false returning updated_at,updated_by`);
    const [made] = await put(actor, 'estimates', 'e1', { total: 5 });
    assert.ok(made.updated_at > new Date('2026-01-01') && made.updated_by === actor, 'time and writer come from the server');
    await put(actor, 'journal', 'j1', { credit: 5 });
    assert.equal((await as(actor, (tx) => tx`select count(*)::int as n from public.workshop_docs where company_id='a'`))[0].n, 2);
    const stranger = crypto.randomUUID();
    assert.equal((await as(stranger, (tx) => tx`select count(*)::int as n from public.workshop_docs`))[0].n, 0);
    await assert.rejects(put(stranger, 'estimates', 'e2', {}), (e) => e.code === '42501');
    await assert.rejects(put(actor, 'estimates', 'e3', {}, 'zz'), (e) => e.code === '42501');
    await assert.rejects(put(actor, 'other', 'x', {}), (e) => ['23514', '42501'].includes(e.code));
    await assert.rejects(as(actor, (tx) => tx`delete from public.workshop_docs`), (e) => e.code === '42501');
    const role = (await sql`select role from public.company_memberships where company_id='a' and user_id=${actor}`)[0].role;
    for (const [now, estimates, journal] of [['mechanic', false, false], ['accountant', false, true], ['office', true, true]]) {
      await sql`update public.company_memberships set role=${now} where company_id='a' and user_id=${actor}`;
      const seen = (await as(actor, (tx) => tx`select kind from public.workshop_docs order by kind`)).map((r) => r.kind);
      assert.deepEqual(seen, [...(estimates ? ['estimates'] : []), ...(journal ? ['journal'] : [])], now);
    }
    await sql`update public.company_memberships set role=${role} where company_id='a' and user_id=${actor}`;
    // 0040: the own settings, for every member, readable by nobody else, not even the owner of the workshop.
    await sql`update public.company_memberships set role='mechanic' where company_id='a' and user_id=${actor}`;
    await put(actor, 'prefs', actor, { uiLang: 'ar' });
    await assert.rejects(put(actor, 'prefs', people[1], {}), (e) => e.code === '42501');
    await assert.rejects(put(stranger, 'prefs', stranger, {}), (e) => e.code === '42501');
    assert.deepEqual((await as(actor, (tx) => tx`select kind from public.workshop_docs`)).map((r) => r.kind), ['prefs']);
    await sql`update public.company_memberships set role=${role} where company_id='a' and user_id=${actor}`;
    assert.equal((await as(people[1], (tx) => tx`select count(*)::int as n from public.workshop_docs where kind='prefs'`))[0].n, 0);
    await assert.rejects(sql.begin(async (tx) => {
      await tx`set local role anon`;
      await tx`select * from public.workshop_docs`;
    }), (e) => e.code === '42501');
    // 0042: the server counts a version; a change based on an older version is refused, never written over.
    {
      const call = (user, kind, rows, company = 'a') => as(user, (tx) => tx`select public.workshop_docs_put(${company}, ${kind}, ${tx.json(rows)}) as v`).then((r) => r[0].v);
      await sql`truncate public.workshop_docs`;
      assert.deepEqual(await call(actor, 'prefs', [{ id: actor, data: { n: 1 }, rev: 0 }]), { done: [{ id: actor, rev: 1 }], refused: [] });
      assert.deepEqual(await call(actor, 'prefs', [{ id: actor, data: { n: 2 }, rev: 0 }]), { done: [], refused: [actor] }, 'a second "new" is refused');
      assert.deepEqual(await call(actor, 'prefs', [{ id: actor, data: { n: 2 }, rev: 1 }]), { done: [{ id: actor, rev: 2 }], refused: [] });
      assert.deepEqual(await call(actor, 'prefs', [{ id: actor, data: { n: 3 }, rev: 1 }]), { done: [], refused: [actor] }, 'a change based on an old version is refused');
      assert.equal((await sql`select data->>'n' as n from public.workshop_docs where kind='prefs'`)[0].n, '2');
      // 0046: no way around the version. A direct update is refused, also the upsert of a device before 1.78.65.
      await assert.rejects(as(actor, (tx) => tx`update public.workshop_docs set data='{"n":9}'::jsonb, rev=1 where kind='prefs'`), (e) => e.code === '42501');
      await assert.rejects(as(actor, (tx) => tx`insert into public.workshop_docs(company_id,kind,id,data) values('a','prefs',${actor},'{"n":9}'::jsonb) on conflict (company_id,kind,id) do update set data=excluded.data`), (e) => e.code === '42501');
      assert.deepEqual(await call(actor, 'prefs', [{ id: actor, data: { n: 3 }, rev: 2 }]), { done: [{ id: actor, rev: 3 }], refused: [] });
      assert.deepEqual(await call(actor, 'clash', [{ id: 'j1@1', data: { of: 'j1' }, rev: 0 }]), { done: [{ id: 'j1@1', rev: 1 }], refused: [] }, 'a clash of the journal is kept in the account');
      await assert.rejects(call(stranger, 'clash', [{ id: 'x', data: {}, rev: 0 }]), (e) => e.code === '42501');
      await assert.rejects(call(stranger, 'prefs', [{ id: stranger, data: {}, rev: 0 }]), (e) => e.code === '42501');
      assert.deepEqual(await call(stranger, 'prefs', [{ id: actor, data: { n: 0 }, rev: 3 }]), { done: [], refused: [actor] }, 'a stranger changes nothing');
      await assert.rejects(call(actor, 'prefs', [{ id: people[1], data: {}, rev: 0 }]), (e) => e.code === '42501');
      await assert.rejects(call(actor, 'prefs', { id: 'x' }), (e) => e.code === '22023');
      await assert.rejects(sql.begin(async (tx) => {
        await tx`set local role anon`;
        await tx`select public.workshop_docs_put('a', 'prefs', '[]'::jsonb)`;
      }), (e) => e.code === '42501');
    }
    await sql`truncate public.workshop_docs`;
    console.log('0039 documents and 0040 own settings: members by role, strangers and anon out, server clock, no hard delete; 0042 versions refuse stale writes OK');
  }
  // 0035: own entries only, the owner sees and removes all of the own workshop, nobody writes for someone else.
  {
    const as = (user, work) =>
      sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true), set_config('request.jwt.claim.sub', ${user}, true)`;
        await tx`set local role authenticated`;
        return await work(tx);
      });
    const roles = await sql`select user_id, role from public.company_memberships where company_id='a' and active`;
    const boss = roles.find((r) => ['developer', 'manager'].includes(r.role))?.user_id ?? actor, worker = people[1];
    await sql`update public.company_memberships set role='manager' where company_id='a' and user_id=${boss}`;
    await sql`update public.company_memberships set role='mechanic' where company_id='a' and user_id=${worker}`;
    assert.notEqual(boss, worker);
    const photo = 'data:image/jpeg;base64,AAAA';
    await as(worker, (tx) => tx`insert into public.maxi_log(company_id,user_id,user_name,at,channel,question,photo) values('a',${boss},'Fremd','2020-01-01','photo','P0171',${photo})`);
    await as(boss, (tx) => tx`insert into public.maxi_log(company_id,channel,question) values('a','text','Umsatz')`);
    const [kept] = await sql`select user_id, user_name, has_photo, at > now() - interval '1 minute' as fresh from public.maxi_log where question='P0171'`;
    assert.deepEqual([kept.user_id, kept.user_name === 'Fremd', kept.has_photo, kept.fresh], [worker, false, true, true]);
    const seen = (user) => as(user, (tx) => tx`select question from public.maxi_log order by question`).then((r) => r.map((x) => x.question));
    assert.deepEqual([await seen(worker), await seen(boss), await seen(crypto.randomUUID())], [['P0171'], ['Umsatz'], []], '0044: the owner reads the own entries only');
    const counted = (user) => as(user, (tx) => tx`select user_id, entries::int as n, (select count(*) from jsonb_object_keys(to_jsonb(c)))::int as fields from public.maxi_log_counts('a') c order by n, user_id`);
    assert.deepEqual([(await counted(boss)).map((r) => r.n), (await counted(boss))[0].fields, (await counted(worker)).length, (await counted(crypto.randomUUID())).length], [[1, 1], 3, 0, 0], '0044: the owner sees how often, the staff and strangers nothing');
    await assert.rejects(as(worker, (tx) => tx`insert into public.maxi_log(company_id,channel) values('zz','text')`), /row-level security/);
    await assert.rejects(as(worker, (tx) => tx`update public.maxi_log set question='x'`), /permission denied/);
    await assert.rejects(as(worker, (tx) => tx`insert into public.maxi_log(company_id,channel,photo) values('a','photo','https://x')`), (e) => e.code === '23514');
    assert.equal((await as(crypto.randomUUID(), (tx) => tx`delete from public.maxi_log returning id`)).length, 0);
    await sql`update public.maxi_log set at = now() - interval '91 days' where question='P0171'`;
    await as(boss, (tx) => tx`insert into public.maxi_log(company_id,channel,question) values('a','voice','Neu')`);
    assert.deepEqual(await seen(boss), ['Neu', 'Umsatz']);
    await as(worker, (tx) => tx`insert into public.maxi_log(company_id,channel,question) values('a','text','Meins')`);
    assert.equal((await as(boss, (tx) => tx`delete from public.maxi_log returning id`)).length, 2, 'the owner removes the own entries only');
    assert.equal((await as(worker, (tx) => tx`delete from public.maxi_log returning id`)).length, 1);
    for (const r of roles) await sql`update public.company_memberships set role=${r.role} where company_id='a' and user_id=${r.user_id}`;
    console.log('0035 history and 0044: own entries only, owner sees counts, no foreign writes, 90 days OK');
  }
  await reset();
  // 0031: reports from inside the app.
  const report = (user, company = 'a', reason = 'wrong', question = 'Frage', answer = 'Antwort') =>
    sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ role: 'authenticated', sub: user })},true),
        set_config('request.jwt.claim.sub',${user ?? ''},true)`;
      return (await tx`select public.wai_report_v1(${company},${reason},${question},${answer}) as r`)[0].r;
    });
  const [reporter, second] = people;
  assert.equal(await report(reporter), 'ok');
  assert.equal(await report(uuid()), 'denied');
  assert.equal(await report(reporter, 'zz'), 'denied');
  for (const bad of [['a', 'spam'], ['a', 'wrong', 'x'.repeat(1001)], ['a', 'wrong', 'x', ''], ['a', 'wrong', 'x', 'y'.repeat(6001)]]) {
    assert.equal(await report(reporter, ...bad), 'invalid');
  }
  await sql`update werkstatt_ai_private.report set created_at=now()-interval '181 days'`;
  const burst = await Promise.all(Array.from({ length: 30 }, () => report(reporter)));
  assert.equal(burst.filter((r) => r === 'ok').length, 20);
  assert.equal(await report(second, 'b'), 'ok');
  assert.equal((await sql`select count(*)::int as n from werkstatt_ai_private.report`)[0].n, 21);
  await sql`update werkstatt_ai_private.budget set turn_cap=2000 where scope='a'`;
  await assert.rejects(sql`update werkstatt_ai_private.budget set turn_cap=20001 where scope='a'`, (e) => e.code === '23514');
  console.log('0031 reports: members only, checked fields, 20 per day also in parallel, 180 days, no table access OK');
} finally {
  await restricted.end();
  await setup.end();
  await sql.end();
}
