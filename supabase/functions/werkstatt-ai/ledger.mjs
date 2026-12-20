// SQL is fixed here. Identity comes exclusively from the verified Auth response.
const transaction = (pool, work) =>
  pool.begin('isolation level read committed', async (sql) => {
    await sql`set local statement_timeout = '3000ms'`;
    await sql`set local lock_timeout = '2000ms'`;
    return work(sql);
  });

async function authorized(sql, { company, user }) {
  await sql`set local role authenticated`;
  await sql`select set_config('request.jwt.claim.sub',${user},true),
    set_config('request.jwt.claims',${JSON.stringify({ sub: user, role: 'authenticated' })},true)`;
  const [row] = await sql`select exists(select 1 from public.company_memberships
      where company_id=${company} and user_id=auth.uid() and active)
    and public.wp_staff_can(${company},'workshop') as allowed`;
  await sql`reset role`;
  if (row.allowed !== true) return false;
  const [grant] = await sql`select 1 from werkstatt_ai_private.entitlement
    where company_id=${company} and active and plan='pilot_mock'
    and expires_at > clock_timestamp() for share`;
  return !!grant;
}

export function ledger(pool) {
  return {
    access(ctx, lease) {
      return transaction(pool, async (sql) => {
        const { company, user, id } = ctx;
        // All admissions serialize on the same global row, then the tenant.
        // Subsequent READ COMMITTED statements see the last lock holder's insert.
        const [global] = await sql`select scope,period::text,cap,turn_cap from werkstatt_ai_private.budget
          where period=date_trunc('month',clock_timestamp() at time zone 'Europe/Berlin')::date
          and scope='' and enabled for update`;
        if (!global) return { code: 'DISABLED' };
        const [tenant] = await sql`select scope,period::text,cap,turn_cap from werkstatt_ai_private.budget
          where period=${global.period} and scope=${company} and enabled for update`;
        if (!tenant || !await authorized(sql, ctx)) return { code: 'DENIED' };
        const [period] =
          await sql`select date_trunc('month',clock_timestamp() at time zone 'Europe/Berlin')::date = ${global.period} as valid`;
        if (!period.valid) return { code: 'DISABLED' };
        const [usage] = await sql`select count(*)::int as turns,
          count(*) filter(where company_id=${company})::int as used,
          coalesce(sum(coalesce(actual,reserved)),0) as total,
          coalesce(sum(coalesce(actual,reserved)) filter(where company_id=${company}),0) as cost
          from werkstatt_ai_private.request where period=${global.period}`;
        const quota = {
          used: usage.used,
          limit: tenant.turn_cap,
          percent: Math.min(
            100,
            Math.floor(100 * Math.max(usage.used / tenant.turn_cap, Number(usage.cost) / Number(tenant.cap))),
          ),
        };
        if (!id) return { quota };
        const [prior] = await sql`select state,fingerprint from werkstatt_ai_private.request
          where company_id=${company} and actor=${user} and request_id=${id}`;
        if (!lease) return { quota, state: prior?.state ?? 'missing' };
        if (prior) return { code: prior.fingerprint === lease.fingerprint ? 'DUPLICATE' : 'CONFLICT' };
        const [rate] = await sql`select
          count(*) filter(where actor=${user} and created_at>clock_timestamp()-interval '1 minute')::int as recent,
          count(*) filter(where actor=${user} and state='reserved')::int as busy,
          count(*) filter(where company_id=${company} and state='reserved')::int as active
          from werkstatt_ai_private.request where actor=${user} or state='reserved'`;
        if (
          rate.recent >= 10 || rate.busy >= 2 || rate.active >= 8 ||
          usage.turns >= global.turn_cap || usage.used >= tenant.turn_cap ||
          BigInt(usage.total) + BigInt(lease.amount) > BigInt(global.cap) ||
          BigInt(usage.cost) + BigInt(lease.amount) > BigInt(tenant.cap)
        ) return { code: 'LIMIT' };
        await sql`insert into werkstatt_ai_private.request
          (company_id,actor,request_id,fingerprint,period,model,tariff,reserved)
          values (${company},${user},${id},${lease.fingerprint},${global.period},${lease.model},${lease.tariff},${lease.amount})`;
        return { state: 'new' };
      });
    },
    settle({ company, user, id }, actual) {
      // Only a reserved row can transition. Ambiguous results never expire or
      // become settled via retry. Settlement can only decrease aggregate usage.
      return transaction(pool, async (sql) => {
        const [updated] = await sql`update werkstatt_ai_private.request
          set actual=${actual}, state=${
          actual === null ? 'uncertain' : 'settled'
        }, finished_at=clock_timestamp()
          where company_id=${company} and actor=${user} and request_id=${id}
          and state='reserved' returning state`;
        return updated?.state;
      });
    },
  };
}
