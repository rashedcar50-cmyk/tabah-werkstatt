import assert from 'node:assert/strict';
import { ledger } from '../../supabase/functions/werkstatt-ai/ledger.mjs';

// 0030: review findings B1-B5 as effective behavior, not as single predicates.
export async function testInvariants(
  { host, sql, setup, restricted, db, invoke, secret, lease, reserve, ctx, actor, people },
) {
  const tune = (admit, reserved, proof) =>
    sql`update werkstatt_ai_private.capacity set admit_cap=${admit},reserved_cap=${reserved},proof_cap=${proof},
      hits=0,started=clock_timestamp()`;
  const count = async (table, where = 'true') =>
    (await sql.unsafe('select count(*)::int as n from werkstatt_ai_private.' + table + ' where ' + where))[0].n;
  const clear = () =>
    sql`truncate werkstatt_ai_private.throttle,werkstatt_ai_private.proof,werkstatt_ai_private.request`;

  // B1: every row age for the same and for another principal, as the definer itself.
  await clear();
  const other = people[1];
  for (const who of [actor, other]) {
    for (const age of ['-10 seconds', '1 second', '50 seconds', '2 minutes']) {
      await sql`insert into werkstatt_ai_private.proof
        values(${who},gen_random_uuid(),clock_timestamp()-${age}::interval,0)`;
    }
  }
  assert.equal((await restricted`delete from werkstatt_ai_private.proof returning 1`).length, 2);
  assert.equal(await count('proof'), 6);
  assert.equal(await count('proof', "expires<=clock_timestamp()-interval '1 minute'"), 0);
  await assert.rejects(
    restricted`update werkstatt_ai_private.proof set expires=clock_timestamp()-interval '1 hour'`,
    (e) => e.code === '42501',
  );
  await assert.rejects(
    restricted`insert into werkstatt_ai_private.proof values(${other},gen_random_uuid(),clock_timestamp(),1)`,
    (e) => e.code === '42501',
  );
  for (const [age, left] of [['0 seconds', 2], ['2 hours', 2], ['23 hours', 2], ['25 hours', 0]]) {
    await sql`truncate werkstatt_ai_private.throttle`;
    await sql`insert into werkstatt_ai_private.throttle(actor,hits,started)
      select unnest(${[actor, other]}::uuid[]),40,clock_timestamp()-${age}::interval`;
    if (left === 0) {
      // Another actor's stale row may be locked and removed, never rewritten.
      await assert.rejects(
        restricted`update werkstatt_ai_private.throttle set hits=1 where actor=${other}`,
        (e) => e.code === '42501',
      );
    }
    await restricted`delete from werkstatt_ai_private.throttle`;
    assert.equal(await count('throttle'), left, 'throttle age ' + age);
  }
  console.log('B1 effective policies: live, margin and active rows of own and other actor undeletable by the definer OK');

  // B2: the ceiling holds under a race of one actor, and settlement ignores it.
  await clear();
  await tune(100000, 10000, 8);
  const work = ctx();
  assert.equal((await reserve(work)).state, 'new');
  const race = await Promise.all(Array.from({ length: 60 }, () => db.access({ company: 'a', user: actor })));
  assert.equal(race.filter((r) => r.quota).length, 7);
  assert.equal(race.filter((r) => r.code === 'LIMIT').length, 53);
  assert.equal(await count('proof'), 8);
  let packet;
  const settle = ledger(actor, secret, (p) => {
    packet = p;
    return invoke(actor, p);
  });
  assert.equal((await settle.settle(work, 5)), 'settled');
  assert.equal(await count('proof'), 9, 'one nonce for one transition');
  assert.deepEqual(await invoke(actor, packet), { error: 'invalid' }, 'settlement replay');
  for (let i = 0; i < 20; i++) assert.equal(await db.settle(work, 0), undefined);
  assert.equal(await count('proof'), 9, 'settlement without transition stores nothing');
  assert.equal((await sql`select actual from werkstatt_ai_private.request`)[0].actual, 5);
  // Same signed settlement twenty times in parallel: one transition, one charge.
  await clear();
  const twice = ctx();
  await reserve(twice);
  const capture = ledger(actor, secret, (p) => {
    packet = p;
    return { state: 'captured' };
  });
  await capture.settle(twice, 9);
  const replies = await Promise.all(Array.from({ length: 20 }, () => invoke(actor, packet)));
  assert.equal(replies.filter((r) => r.state === 'settled').length, 1);
  assert.equal(replies.filter((r) => r.error === 'invalid').length, 19);
  // A held reservation lock delays reservations for a bounded time, not reads or settlements.
  const held = ctx();
  await reserve(held);
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(1463896393,30)`;
    assert.ok((await db.access({ company: 'a', user: actor })).quota);
    assert.equal(await db.settle(held, 3), 'settled');
    await assert.rejects(reserve(ctx()), (e) => e.code === '55P03');
  });
  console.log('B2 nonce ceiling 8 under 60 parallel calls, settlement at the ceiling, replay 1/20, bounded wait OK');

  // B3: retention without traffic, by the operator only, within its limits.
  await clear();
  await tune(100000, 10000, 10000);
  await sql`insert into werkstatt_ai_private.proof
    select gen_random_uuid(),gen_random_uuid(),clock_timestamp()-interval '25 hours',0 from generate_series(1,700)`;
  await sql`insert into werkstatt_ai_private.proof
    select gen_random_uuid(),gen_random_uuid(),clock_timestamp()-a::interval,0
    from unnest(array['30 seconds','-10 seconds']) a`;
  await sql`insert into werkstatt_ai_private.throttle(actor,hits,started)
    select gen_random_uuid(),3,clock_timestamp()-interval '49 hours' from generate_series(1,600)`;
  await sql`insert into werkstatt_ai_private.throttle(actor,hits) values(${other},3)`;
  const stuck = ctx();
  await reserve(stuck);
  // That call also swept one batch of each table.
  const maintain = async (n) => (await setup`select werkstatt_ai_private.maintain(${n}) as r`)[0].r;
  const one = await maintain(400);
  assert.deepEqual(
    [one.proof_deleted, one.proof_late, one.throttle_deleted, one.throttle_late, one.alarm],
    [400, 100, 400, 0, true],
  );
  const two = await maintain(400);
  assert.deepEqual([two.proof_deleted, two.proof_due, two.throttle_due, two.alarm], [100, 0, 0, false]);
  assert.equal(two.proof_rows, 3);
  assert.equal(two.throttle_rows, 1);
  await sql`update werkstatt_ai_private.request set created_at=clock_timestamp()-interval '16 minutes'`;
  const three = await maintain(1);
  assert.deepEqual([three.reserved_stuck, three.alarm], [1, true]);
  assert.equal(await count('request', "state='reserved'"), 1, 'ledger untouched');
  await db.settle(stuck, 0);
  for (const n of [0, 10001, null]) await assert.rejects(maintain(n), (e) => e.code === '22023');
  await assert.rejects(restricted`select werkstatt_ai_private.maintain(1)`, (e) => e.code === '42501');
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await assert.rejects(
      sql.begin(async (tx) => {
        await tx.unsafe('set local session authorization ' + role);
        await tx`select werkstatt_ai_private.maintain(1)`;
      }),
      (e) => e.code === '42501',
    );
  }
  // A stale throttle row in use: the sweeping caller neither waits nor fails.
  await sql`truncate werkstatt_ai_private.throttle`;
  await sql`insert into werkstatt_ai_private.throttle(actor,hits,started)
    values(${other},3,clock_timestamp()-interval '2 days')`;
  await sql.begin(async (tx) => {
    await tx`select 1 from werkstatt_ai_private.throttle where actor=${other} for update`;
    const begun = performance.now();
    assert.ok((await db.access({ company: 'a', user: actor })).quota);
    assert.ok(performance.now() - begun < 1500);
  });
  assert.equal(await count('throttle'), 1);
  console.log('B3 operator maintenance without traffic, batches, alarms, denied roles, no wait on used rows OK');

  // B4: two accounting periods at once. A test copy of the function books the previous month.
  await clear();
  await tune(100000, 5, 10000);
  await sql`insert into werkstatt_ai_private.budget(scope,period,cap,turn_cap,enabled)
    select scope,(period-interval '1 month')::date,100000,100,true from werkstatt_ai_private.budget
      where period=date_trunc('month',now() at time zone 'Europe/Berlin')::date
    on conflict(period,scope) do update set cap=100000,turn_cap=100,enabled=true`;
  const [{ def }] = await sql`select pg_get_functiondef('public.wai_mock_v1(text,text)'::regprocedure) as def`;
  const month = "date_trunc('month',clock_timestamp() at time zone 'Europe/Berlin')::date";
  assert.equal(def.split(month).length, 3);
  await sql.unsafe(
    def.replace('public.wai_mock_v1', 'public.wai_previous_test')
      .replaceAll(month, '(' + month + "-interval '1 month')::date"),
  );
  await sql`alter function public.wai_previous_test(text,text) owner to wai_rpc_owner`;
  await sql`grant execute on function public.wai_previous_test(text,text) to authenticated`;
  const previous = (user) =>
    ledger(user, secret, (p) =>
      sql.begin(async (tx) => {
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claims',${
          JSON.stringify({ role: 'authenticated', sub: user })
        },true)`;
        const [r] = await tx`select public.wai_previous_test(${p.p_body},${p.p_mac}) as result`;
        return r.result;
      }));
  for (let round = 0; round < 3; round++) {
    await sql`truncate werkstatt_ai_private.request`;
    const mixed = await Promise.all(people.map((p, i) => {
      const c = ctx(i % 4 < 2 ? 'a' : 'b', p);
      return i % 2 ? reserve(c) : previous(p).access(c, lease);
    }));
    assert.equal(mixed.filter((r) => r.state === 'new').length, 5);
    assert.equal(mixed.filter((r) => r.code === 'LIMIT').length, 95);
  }
  await sql`truncate werkstatt_ai_private.request`;
  await sql`drop function public.wai_previous_test(text,text)`;
  // Lowering, removing and restoring the limits against running reservations.
  await tune(100000, 50, 10000);
  const wave = people.map((p, i) => reserve(ctx(i % 2 ? 'a' : 'b', p)));
  await sql`update werkstatt_ai_private.capacity set reserved_cap=3`;
  const at = await count('request', "state='reserved'");
  const results = await Promise.all(wave);
  assert.equal(results.filter((r) => r.state === 'new').length, Math.max(at, 3), 'nothing above the lowered cap');
  await sql`truncate werkstatt_ai_private.request`;
  const closing = people.map((p, i) => reserve(ctx(i % 2 ? 'a' : 'b', p)));
  const [kept] = await sql`delete from werkstatt_ai_private.capacity returning *`;
  const closed = await count('request', "state='reserved'");
  await Promise.all(closing);
  assert.equal(await count('request', "state='reserved'"), closed, 'nothing reserved after the row is gone');

  // B5: disabled means no write at all, for every operation except settlement.
  await clear();
  await sql`insert into werkstatt_ai_private.throttle(actor,hits) values(${other},40)`;
  await sql`insert into werkstatt_ai_private.proof
    values(gen_random_uuid(),gen_random_uuid(),clock_timestamp()-interval '2 minutes',0)`;
  assert.equal(await db.admit(actor), 'DISABLED');
  assert.equal(await db.admit(other), 'DISABLED', 'not a rate limit answer');
  assert.deepEqual(await db.access({ company: 'a', user: actor }), { code: 'DISABLED' });
  assert.deepEqual(await db.access(ctx()), { code: 'DISABLED' });
  assert.deepEqual(await reserve(ctx()), { code: 'DISABLED' });
  assert.deepEqual([await count('proof'), await count('throttle'), await count('request')], [1, 1, 0]);
  await sql`insert into werkstatt_ai_private.capacity ${sql(kept)}`;
  const accepted = ctx();
  assert.equal((await reserve(accepted)).state, 'new');
  await sql`delete from werkstatt_ai_private.capacity`;
  assert.equal(await db.settle(accepted, 4), 'settled');
  await sql`insert into werkstatt_ai_private.capacity ${sql(kept)}`;
  await tune(100000, 10000, 10000);
  await clear();
  console.log('B4 5/100 across two periods in three rounds, changed and removed limits; B5 disabled without writes, settlement open OK');

  // Lifecycle: changes of the limits against calls that already run.
  const signed = async (work) => {
    let p;
    await work(ledger(actor, secret, (x) => {
      p = x;
      return { state: 'captured', accepted: true };
    })).catch(() => {});
    return p;
  };
  const state = async () => [await count('proof'), await count('throttle'), await count('request')];
  const restore = () => sql`insert into werkstatt_ai_private.capacity ${sql(kept)}`;
  await tune(100000, 10000, 64);
  const pending = ctx();
  await reserve(pending);
  // The removal waits for a running call. Calls that come later queue behind it and end closed.
  let release;
  const gate = new Promise((done) => release = done);
  let entered;
  const inside = new Promise((done) => entered = done);
  const first = await signed((l) => l.access({ company: 'a', user: actor }));
  const running = sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ role: 'authenticated', sub: actor })},true)`;
    const [r] = await tx`select public.wai_mock_v1(${first.p_body},${first.p_mac}) as result`;
    entered();
    await gate;
    return r.result;
  });
  await inside;
  let removed = false;
  const removal = sql`delete from werkstatt_ai_private.capacity`.then(() => removed = true);
  await new Promise((done) => setTimeout(done, 250));
  assert.equal(removed, false, 'removal waits for the running call');
  const queued = [db.admit(actor), db.access({ company: 'a', user: actor }), db.access(pending), reserve(ctx())];
  assert.equal(await db.settle(pending, 6), 'settled', 'settlement does not wait for the change');
  await new Promise((done) => setTimeout(done, 100));
  release();
  assert.ok((await running).quota);
  await removal;
  const boundary = await state();
  assert.deepEqual(await Promise.all(queued), [
    'DISABLED',
    { code: 'DISABLED' },
    { code: 'DISABLED' },
    { code: 'DISABLED' },
  ]);
  // Two ordinary nonces (reservation, running call) and one settlement nonce, nothing after the commit.
  assert.deepEqual(boundary, [3, 0, 1]);
  assert.deepEqual(await state(), boundary);
  assert.equal(await count('proof', 'slot=0'), 1);
  // Waves against the removal: after its commit no table changes, except by settlement.
  for (let round = 0; round < 5; round++) {
    await clear();
    await restore();
    const wave = people.slice(0, 60).map((p, i) =>
      i % 3 ? db.access({ company: 'a', user: p }) : i % 2 ? reserve(ctx('b', p)) : db.admit(p)
    );
    await new Promise((done) => setTimeout(done, round * 15));
    await sql`delete from werkstatt_ai_private.capacity`;
    const after = await state();
    const [row] = await sql`select actor,company_id,request_id from werkstatt_ai_private.request limit 1`;
    await Promise.all(wave);
    assert.deepEqual(await state(), after, 'no write after the removal committed');
    if (row) {
      const work = { company: row.company_id, user: row.actor, id: row.request_id };
      assert.equal(await db.settle(work, 1), 'settled');
      assert.deepEqual(await state(), [after[0] + 1, after[1], after[2]], 'one settlement nonce only');
    }
  }
  // A lower nonce ceiling is refused while live nonces sit above it, in place and by replacement.
  await clear();
  await restore();
  await tune(100000, 10000, 64);
  for (let i = 0; i < 20; i++) assert.ok((await db.access({ company: 'a', user: actor })).quota);
  await assert.rejects(tune(100000, 10000, 8), (e) => e.code === '55000');
  assert.equal((await sql`select proof_cap from werkstatt_ai_private.capacity`)[0].proof_cap, 64);
  await sql`delete from werkstatt_ai_private.capacity`;
  await assert.rejects(
    sql`insert into werkstatt_ai_private.capacity(admit_cap,reserved_cap,proof_cap) values(9,9,8)`,
    (e) => e.code === '55000',
  );
  await sql`update werkstatt_ai_private.proof set expires=clock_timestamp()-interval '1 second' where slot>5`;
  await sql`insert into werkstatt_ai_private.capacity(admit_cap,reserved_cap,proof_cap) values(9,9,8)`;
  const lowered = await Promise.all(Array.from({ length: 30 }, () => db.access({ company: 'a', user: actor })));
  assert.equal(lowered.filter((r) => r.quota).length, 3, '5 live and 3 new under a ceiling of 8');
  assert.equal(await count('proof', 'expires>clock_timestamp()'), 8);
  // A change that cannot get its lock gives up and leaves the limits as they were.
  await sql.begin(async (tx) => {
    await tx`select 1 from werkstatt_ai_private.capacity`;
    await assert.rejects(sql`delete from werkstatt_ai_private.capacity`, (e) => e.code === '55P03');
  });
  assert.equal(await count('capacity'), 1);
  await assert.rejects(
    sql.begin('isolation level repeatable read', (tx) => tx`delete from werkstatt_ai_private.capacity`),
    (e) => e.code === '25000',
  );
  // Real death of a worker process after dispatch: the charge stays, nothing is replayed.
  await clear();
  await tune(100000, 1, 10000);
  const lost = ctx();
  const child = new Deno.Command(Deno.execPath(), {
    args: [
      'run',
      '--config',
      'tests/wai/deno.json',
      '--node-modules-dir=none',
      '--no-lock',
      '--allow-read',
      '--allow-write=' + host,
      '--allow-env',
      '--allow-net=127.0.0.1,unix:' + host + '/.s.PGSQL.5432',
      'tests/wai/crash.mjs',
      host,
      actor,
      secret,
      JSON.stringify({ company_id: 'a', request_id: lost.id, message: 'Hallo', lang: 'de' }),
    ],
    stdout: 'piped',
    stderr: 'inherit',
  }).spawn();
  const reader = child.stdout.getReader();
  const { value } = await reader.read();
  assert.match(new TextDecoder().decode(value), /dispatched/);
  child.kill('SIGKILL');
  assert.equal((await child.status).signal, 'SIGKILL');
  reader.releaseLock();
  await child.stdout.cancel();
  const orphan = async () =>
    (await sql`select state,reserved,actual from werkstatt_ai_private.request where request_id=${lost.id}`)[0];
  assert.deepEqual({ ...await orphan() }, { state: 'reserved', reserved: 2640, actual: null });
  assert.equal((await db.access(lost)).state, 'reserved', 'status stays readable');
  assert.ok(['DUPLICATE', 'CONFLICT'].includes((await reserve(lost)).code), 'no second dispatch');
  assert.equal((await reserve(ctx('b', people[3]))).code, 'LIMIT', 'the orphan holds its shared slot');
  await sql`update werkstatt_ai_private.request set created_at=clock_timestamp()-interval '16 minutes'`;
  assert.equal((await maintain(1)).alarm, true, 'the operator is told');
  await setup`select werkstatt_ai_private.quarantine_reserved('a',${actor},${lost.id},'incident-WAI-0002')`;
  assert.deepEqual({ ...await orphan() }, { state: 'uncertain', reserved: 2640, actual: null });
  assert.equal((await maintain(1)).alarm, false);
  assert.equal((await reserve(ctx('b', people[3]))).state, 'new', 'slot free again');
  console.log('worker process killed after dispatch: charge kept, no replay, alarm, quarantine, recovery OK');
  await clear();
  await tune(100000, 10000, 10000);
  console.log('lifecycle: removal waits for running calls, no write after it, lower ceiling needs a drain, bounded change OK');
}
