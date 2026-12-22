import assert from 'node:assert/strict';

// 0029: limits shared by every worker and actor, and retention that does not
// depend on the same actor coming back.
export async function testLimits({ sql, restricted, db, reserve, ctx, actor, people, rows, uuid }) {
  const tune = (admit, reserved, proof) =>
    sql`update werkstatt_ai_private.capacity set admit_cap=${admit},reserved_cap=${reserved},proof_cap=${proof},
      hits=0,started=clock_timestamp()`;
  const count = async (table, where = 'true') =>
    (await sql.unsafe('select count(*)::int as n from werkstatt_ai_private.' + table + ' where ' + where))[0].n;
  await sql`truncate werkstatt_ai_private.throttle,werkstatt_ai_private.proof`;

  // 100 distinct actors in parallel: the shared window admits exactly its cap.
  await tune(25, 10000, 10000);
  const admitted = await Promise.all(people.map((p) => db.admit(p)));
  assert.equal(admitted.filter((x) => x === true).length, 25);
  assert.equal(admitted.filter((x) => x === false).length, 75);
  assert.equal((await sql`select hits from werkstatt_ai_private.capacity`)[0].hits, 25);
  assert.equal(await db.admit(actor), false);
  await sql`update werkstatt_ai_private.capacity set started=clock_timestamp()-interval '61 seconds'`;
  assert.equal(await db.admit(actor), true, 'new shared window');
  assert.equal((await sql`select hits from werkstatt_ai_private.capacity`)[0].hits, 1);
  // The per-actor limit still applies below the shared one.
  await tune(100000, 10000, 10000);
  await sql`truncate werkstatt_ai_private.throttle`;
  const one = uuid();
  const own = await Promise.all(Array.from({ length: 50 }, () => db.admit(one)));
  assert.equal(own.filter((x) => x === true).length, 40);
  assert.equal((await sql`select hits from werkstatt_ai_private.capacity`)[0].hits, 40, 'refused actor calls are not counted');
  console.log('shared admission window: 25/100 across actors, reset, per-actor 40/50 unchanged OK');

  // 100 parallel reservations in two workshops: never more open rows than the shared cap.
  await sql`truncate werkstatt_ai_private.throttle,werkstatt_ai_private.request`;
  await tune(100000, 5, 10000);
  const first = await Promise.all(people.map((p, i) => reserve(ctx(i % 2 ? 'a' : 'b', p))));
  assert.equal(first.filter((r) => r.state === 'new').length, 5);
  assert.equal(first.filter((r) => r.code === 'LIMIT').length, 95);
  assert.equal(await count('request', "state='reserved'"), 5);
  // Settlement frees a shared slot, an uncertain result as well. The charge stays.
  const open = await rows();
  const done = { company: open[0].company_id, user: open[0].actor, id: open[0].request_id };
  assert.equal(await db.settle(done, 30), 'settled');
  assert.equal((await reserve(ctx('a', people[98]))).state, 'new');
  assert.equal((await reserve(ctx('a', people[96]))).code, 'LIMIT');
  // Without the row: nothing new, but dispatched work can still be settled.
  const kept = await sql`delete from werkstatt_ai_private.capacity returning *`;
  const pending = (await rows()).find((r) => r.state === 'reserved');
  const late = { company: pending.company_id, user: pending.actor, id: pending.request_id };
  assert.equal(await db.admit(actor), 'DISABLED');
  assert.deepEqual(await reserve(ctx('b', people[97])), { code: 'DISABLED' });
  assert.deepEqual(await db.access(late), { code: 'DISABLED' });
  assert.equal(await db.settle(late, 12), 'settled');
  await sql`insert into werkstatt_ai_private.capacity ${sql(kept[0])}`;
  assert.equal((await db.access(late)).state, 'settled');
  for (
    const bad of [
      "insert into werkstatt_ai_private.capacity(singleton,admit_cap,reserved_cap,proof_cap) values(false,1,1,8)",
      'update werkstatt_ai_private.capacity set admit_cap=0',
      'update werkstatt_ai_private.capacity set reserved_cap=10001',
      'update werkstatt_ai_private.capacity set proof_cap=7',
      'update werkstatt_ai_private.capacity set hits=-1',
    ]
  ) await assert.rejects(sql.unsafe(bad), (e) => ['23514', '23505'].includes(e.code), bad);
  console.log('shared reservation ceiling: 5/100, slot freed by settlement, missing row closed, settlement open OK');

  // Retention: rows of actors who never return are removed by someone else's call.
  await sql`truncate werkstatt_ai_private.throttle,werkstatt_ai_private.proof,werkstatt_ai_private.request`;
  await tune(100000, 10000, 10000);
  await sql`insert into werkstatt_ai_private.proof
    select gen_random_uuid(),gen_random_uuid(),clock_timestamp()-interval '2 minutes',0 from generate_series(1,450)`;
  await sql`insert into werkstatt_ai_private.proof
    select gen_random_uuid(),gen_random_uuid(),clock_timestamp()-interval '20 seconds',0 from generate_series(1,4)`;
  await sql`insert into werkstatt_ai_private.proof
    select gen_random_uuid(),gen_random_uuid(),clock_timestamp()+interval '10 seconds',1 from generate_series(1,3)`;
  await sql`insert into werkstatt_ai_private.throttle(actor,hits,started)
    select gen_random_uuid(),40,clock_timestamp()-interval '2 days' from generate_series(1,300)`;
  const fresh = uuid();
  await sql`insert into werkstatt_ai_private.throttle(actor,hits) values(${fresh},40)`;
  assert.ok((await db.access({ company: 'a', user: actor })).quota);
  assert.equal(await count('proof', "expires<=clock_timestamp()-interval '1 minute'"), 250, 'one bounded batch');
  assert.equal(await count('throttle', "started<=clock_timestamp()-interval '1 day'"), 100);
  // Concurrent callers: nobody waits for the sweeper, nothing fails, the rest goes.
  const burst = await Promise.all(people.slice(0, 40).map((p) => db.access({ company: 'a', user: p })));
  assert.ok(burst.every((r) => r.quota));
  await db.access({ company: 'a', user: actor });
  assert.equal(await count('proof', "expires<=clock_timestamp()-interval '1 minute'"), 0);
  assert.equal(await count('throttle', "started<=clock_timestamp()-interval '1 day'"), 0);
  assert.equal(await count('proof', "expires>clock_timestamp()-interval '25 seconds' and expires<=clock_timestamp()"), 4, 'inside the margin kept');
  assert.equal(await count('throttle', 'true'), 1);
  assert.equal(await db.admit(fresh), false, 'active throttle row untouched');
  // The definer itself cannot remove a live nonce or an active throttle row, nor tune the caps.
  const live = (await sql`select actor,nonce from werkstatt_ai_private.proof where expires>clock_timestamp() limit 1`)[0];
  assert.equal((await restricted`delete from werkstatt_ai_private.proof where nonce=${live.nonce} returning 1`).length, 0);
  assert.equal((await restricted`delete from werkstatt_ai_private.throttle where actor=${fresh} returning 1`).length, 0);
  for (
    const denied of [
      'update werkstatt_ai_private.capacity set admit_cap=100000',
      'delete from werkstatt_ai_private.capacity',
      "insert into werkstatt_ai_private.capacity(admit_cap,reserved_cap,proof_cap) values(1,1,8)",
    ]
  ) await assert.rejects(restricted.unsafe(denied), (e) => e.code === '42501', denied);
  // Live nonces per actor are capped. The cap never blocks other actors.
  await sql`truncate werkstatt_ai_private.proof`;
  await tune(100000, 10000, 8);
  const busy = people[5];
  await sql`insert into werkstatt_ai_private.proof
    select ${busy},gen_random_uuid(),clock_timestamp()+interval '10 seconds',i from generate_series(1,8) i`;
  assert.deepEqual(await db.access({ company: 'a', user: busy }), { code: 'LIMIT' });
  assert.equal(await count('proof', 'true'), 8, 'no allocation above the cap');
  assert.ok((await db.access({ company: 'a', user: people[6] })).quota);
  await sql`update werkstatt_ai_private.proof set expires=clock_timestamp()-interval '1 second' where actor=${busy}`;
  assert.ok((await db.access({ company: 'a', user: busy })).quota, 'expired nonces do not count');
  await tune(100000, 10000, 10000);
  await sql`truncate werkstatt_ai_private.throttle,werkstatt_ai_private.proof,werkstatt_ai_private.request`;
  console.log(
    'retention: 450 expired proofs and 300 stale throttle rows of absent actors swept in batches of 200, margin and live rows kept, per-actor nonce cap OK',
  );
}
