import { testEntry } from './entry.mjs';
import postgres from 'npm:postgres@3.4.7';
import assert from 'node:assert/strict';
import { ledger } from '../../supabase/functions/werkstatt-ai/ledger.mjs';
import { handler } from '../../supabase/functions/werkstatt-ai/core.mjs';
const host = Deno.args[0];
assert.match(host, /^\/tmp\/wai-pg\.\w{8}$/);
const sql = postgres({
  host,
  user: 'postgres',
  database: 'postgres',
  port: 5432,
  max: 105,
  onnotice: () => {},
});
const setup = postgres({
  host,
  user: 'postgres',
  database: 'postgres',
  port: 5432,
  max: 1,
  onnotice: () => {},
});
const restricted = postgres({
  host,
  user: 'wai_runner',
  database: 'postgres',
  port: 5432,
  prepare: false,
  max: 105,
  onnotice: () => {},
});
const db = ledger(restricted);
const uuid = () => crypto.randomUUID();
const actor = uuid();
const ctx = (company = 'a', user = actor) => ({ company, user, id: uuid() });
const lease = { model: 'gpt-6-luna', tariff: 'test', fingerprint: 'a'.repeat(64), amount: 100 };
const reserve = (c) => db.access(c, lease);
const rows = async () => await sql`select * from werkstatt_ai_private.request`;
const migration = async (name) => Deno.readTextFile('supabase/migrations/' + name + '.sql');
async function reset(global = 100000, tenant = 100000) {
  await sql`truncate werkstatt_ai_private.request`;
  await sql`update werkstatt_ai_private.budget set enabled=true,turn_cap=100,
    cap=case when scope='' then ${global}::bigint else ${tenant}::bigint end`;
}
try {
  // Synthetic Supabase Auth boundary. Reuse actual membership RLS, role and lock helpers.
  await setup.unsafe(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('request.jwt.claim.sub',true)::uuid $$;
    grant usage on schema auth to authenticated;`);
  for (
    const [file, stop] of [
      ['0001_workshop_tables', 'create table public.customers'],
      ['0002_membership_and_staff', 'create or replace function public.wp_stamp_actor'],
      ['0018_company_verification', 'create table if not exists public.workshop_verifications'],
      ['0019_trial_limits', '-- One restrictive policy'],
    ]
  ) {
    const source = await migration(file);
    assert.ok(source.includes(stop));
    await setup.unsafe(source.split(stop)[0] + 'commit;');
  }
  await setup.unsafe(await migration('0025_werkstatt_ai_mock'));
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await assert.rejects(
      sql.begin(async (tx) => {
        await tx.unsafe('set local role ' + role);
        await tx`select * from werkstatt_ai_private.request`;
      }),
      (e) => e.code === '42501',
    );
  }
  // Test-only role. Row locking needs an UPDATE privilege, while WITH CHECK
  // false rules out changing configuration. No application role gets a grant.
  await setup.unsafe(`
    create role wai_runner login noinherit nosuperuser nobypassrls;
    grant authenticated to wai_runner;
    grant usage on schema werkstatt_ai_private to wai_runner;
    set search_path=werkstatt_ai_private;
    grant select on entitlement,budget,request,throttle to wai_runner;
    grant update(active) on entitlement to wai_runner;
    grant update(enabled) on budget to wai_runner;
    grant insert(actor,hits),update(started,hits) on throttle to wai_runner;
    grant insert(company_id,actor,request_id,fingerprint,period,model,tariff,reserved),
          update(state,finished_at,actual) on request to wai_runner;
    create policy budget_lock on budget for all to wai_runner using(true) with check(false);
    create policy grant_lock on entitlement for all to wai_runner using(true) with check(false);
    create policy ledger_read on request for select to wai_runner using(true);
    create policy ledger_reserve on request for insert to wai_runner with check(state='reserved');
    create policy ledger_settle on request for update to wai_runner using(state='reserved')
      with check(state in ('settled','uncertain'));
    create policy rate_access on throttle for all to wai_runner using(true) with check(true);
    reset search_path;`);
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
      const [row] = await sql`select exists(select 1 from pg_stat_activity where usename='wai_runner'
        and wait_event_type='Lock' and query like '%werkstatt_ai_private.budget%') as waiting`;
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
  await testEntry(restricted, actor, rows);
  await sql`truncate werkstatt_ai_private.throttle`;
  for (const [global, tenant, expected] of [[700, 10000, 7], [10000, 300, 6]]) {
    await reset(global, tenant);
    const results = await Promise.all(people.map((p, i) => reserve(ctx(i % 2 ? 'a' : 'b', p))));
    assert.equal(results.filter((r) => r.state === 'new').length, expected);
    assert.equal(results.filter((r) => r.code === 'LIMIT').length, 100 - expected);
    const entries = await rows();
    assert.equal(entries.length, expected);
    for (const c of ['a', 'b']) assert.ok(entries.filter((r) => r.company_id === c).length * 100 <= tenant);
    console.log('100 workers, global', global, 'tenant', tenant, 'reserved', entries.length * 100);
  }
  await reset(100, 100);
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
  for (const role of ['wai_runner', 'authenticated', 'service_role', 'anon']) {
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
  const [kept] = await sql`select actual,reserved,recovery_ref from werkstatt_ai_private.request where request_id=${orphanA.id}`;
  assert.deepEqual({ ...kept }, { actual: null, reserved: 100, recovery_ref: 'incident-WAI-0001' });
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
  const holder = postgres({ host, user: 'postgres', database: 'postgres', port: 5432, max: 1, onnotice: () => {} });
  const waiters = async (n) => {
    for (let i = 0;; i++) {
      const [w] = await sql`select count(*)::int as n from pg_stat_activity
        where wait_event_type='Lock' and query like '%werkstatt_ai_private.%'`;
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
      const out = { type: 'function_call', name: 'general_chat', call_id: 'local', arguments: '{"language":"de"}' };
      return { status: 'completed', output: [out], usage: { input_tokens: 10, output_tokens: 10 } };
    },
  });
  assert.equal(live.status, 503);
  assert.equal(dispatched, 1);
  const [after] = await sql`select state,actual,reserved from werkstatt_ai_private.request where request_id=${liveId}`;
  assert.equal(after.state, 'uncertain');
  assert.equal(after.actual, null);
  assert.ok(after.reserved > 0);
  assert.equal((await post(liveId)).status, 409);
  assert.equal(dispatched, 1);
  console.log('orphan recovery: owner-only, evidence ref, full charge kept, no replay/dispatch, lock-ordered both ways, staggered race', settledWins, '/', quarantineWins, 'OK');
} finally {
  await restricted.end();
  await setup.end();
  await sql.end();
}
