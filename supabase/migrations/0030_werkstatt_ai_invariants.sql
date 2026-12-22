-- Forward from 0029, which stays unchanged. Closes review findings B1-B5:
-- command-specific policies, one atomic nonce ceiling, settlement independent of
-- capacity, a reservation ceiling across periods, no writes while disabled and an
-- operator routine for retention. No capacity row, key or schedule is created.
begin;
-- Every 0029 call that already read the limits or stored a nonce finishes first.
-- A 0029 call that waits here continues with its old body after the commit. It
-- then fails as a whole, because it cannot name the new mandatory slot.
set local lock_timeout='5s';
lock table werkstatt_ai_private.throttle,werkstatt_ai_private.capacity,werkstatt_ai_private.proof
  in access exclusive mode;
-- 0027 used FOR ALL. Together with the DELETE grants that also covered an actor's
-- own live nonces and active throttle row. Deletion now has only the age rules.
drop policy consume on werkstatt_ai_private.proof;
create policy proof_own on werkstatt_ai_private.proof for select to wai_rpc_owner
  using(actor=werkstatt_ai_private.request_actor());
create policy proof_add on werkstatt_ai_private.proof for insert to wai_rpc_owner
  with check(actor=werkstatt_ai_private.request_actor());
drop policy rate_access on werkstatt_ai_private.throttle;
create policy rate_own on werkstatt_ai_private.throttle for select to wai_rpc_owner
  using(actor=werkstatt_ai_private.request_actor());
create policy rate_add on werkstatt_ai_private.throttle for insert to wai_rpc_owner
  with check(actor=werkstatt_ai_private.request_actor());
create policy rate_count on werkstatt_ai_private.throttle for update to wai_rpc_owner
  using(actor=werkstatt_ai_private.request_actor()) with check(actor=werkstatt_ai_private.request_actor());
-- Lets the sweeper lock stale rows with SKIP LOCKED, never change them.
create policy stale_lock on werkstatt_ai_private.throttle for update to wai_rpc_owner
  using(current_user='wai_rpc_owner' and werkstatt_ai_private.request_actor() is not null
    and started<=clock_timestamp()-interval '1 day') with check(false);
-- Slot of a live nonce below the ceiling, 0 for settlements. No default: a writer
-- that does not know the ceiling must fail. Nonces from 0029 keep their replay
-- protection and take slots, so they count against the ceiling from the start.
alter table werkstatt_ai_private.proof add column slot integer check(slot>=0);
update werkstatt_ai_private.proof p set slot=case when p.expires>clock_timestamp() then q.i else 0 end
  from (select actor,nonce,row_number() over(partition by actor order by expires desc,nonce) i
    from werkstatt_ai_private.proof) q where q.actor=p.actor and q.nonce=p.nonce;
alter table werkstatt_ai_private.proof alter column slot set not null;
-- Duplicate of the index from 0027.
drop index werkstatt_ai_private.proof_expires;

-- Every call except settlement reads the capacity row first and keeps that table
-- lock until it ends. A change of the limits takes the exclusive lock, so it waits
-- for all of them, and calls that start later see the committed change. It gives
-- up after 1.5 seconds, before waiting callers reach their own timeout.
-- Counting admissions does not fire this.
create function werkstatt_ai_private.capacity_guard() returns trigger
language plpgsql security invoker set search_path=pg_catalog set lock_timeout='1500ms' as $$
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'limits change needs read committed' using errcode='25000';
  end if;
  lock table werkstatt_ai_private.capacity in access exclusive mode;
  return null;
end $$;
revoke all on function werkstatt_ai_private.capacity_guard() from public,anon,authenticated,service_role;
create trigger capacity_change before insert or delete or truncate
  or update of singleton,admit_cap,reserved_cap,proof_cap
  on werkstatt_ai_private.capacity for each statement execute function werkstatt_ai_private.capacity_guard();
-- A lower nonce ceiling is accepted only when no live nonce sits above it. Remove
-- the row, wait for the 20 seconds a nonce can live, then insert the new limits.
create function werkstatt_ai_private.capacity_fit() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if exists(select from werkstatt_ai_private.proof where slot>new.proof_cap and expires>clock_timestamp()) then
    raise exception 'live nonces above proof_cap, drain first' using errcode='55000';
  end if;
  return null;
end $$;
revoke all on function werkstatt_ai_private.capacity_fit() from public,anon,authenticated,service_role;
create trigger capacity_fits after insert or update of proof_cap
  on werkstatt_ai_private.capacity for each row execute function werkstatt_ai_private.capacity_fit();
-- Same check for the 0029 nonces that just took slots. Stops the upgrade if they
-- do not fit: stop callers and repeat after 20 seconds.
update werkstatt_ai_private.capacity set proof_cap=proof_cap;

-- Operator retention, independent of traffic. Never touches live nonces, the
-- one-minute margin, throttle rows younger than a day or the ledger.
create function werkstatt_ai_private.maintain(p_batch integer) returns jsonb
language plpgsql security invoker set search_path=pg_catalog set lock_timeout='5s' as $$
declare
  p integer; t integer; s jsonb;
begin
  if p_batch is null or p_batch not between 1 and 10000 then
    raise exception 'batch must be 1 to 10000' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(1463896393,29);
  delete from werkstatt_ai_private.proof where ctid in (select ctid from werkstatt_ai_private.proof
    where expires<=clock_timestamp()-interval '1 minute' order by expires limit p_batch);
  get diagnostics p = row_count;
  delete from werkstatt_ai_private.throttle where ctid in (select ctid from werkstatt_ai_private.throttle
    where started<=clock_timestamp()-interval '1 day' order by started limit p_batch for update skip locked);
  get diagnostics t = row_count;
  select jsonb_build_object('proof_deleted',p,'throttle_deleted',t,
    'proof_rows',(select count(*) from werkstatt_ai_private.proof),
    'proof_due',(select count(*) from werkstatt_ai_private.proof where expires<=clock_timestamp()-interval '1 minute'),
    'proof_late',(select count(*) from werkstatt_ai_private.proof where expires<=clock_timestamp()-interval '24 hours'),
    'throttle_rows',(select count(*) from werkstatt_ai_private.throttle),
    'throttle_due',(select count(*) from werkstatt_ai_private.throttle where started<=clock_timestamp()-interval '1 day'),
    'throttle_late',(select count(*) from werkstatt_ai_private.throttle where started<=clock_timestamp()-interval '48 hours'),
    'reserved',(select count(*) from werkstatt_ai_private.request where state='reserved'),
    'reserved_stuck',(select count(*) from werkstatt_ai_private.request where state='reserved'
      and created_at<=clock_timestamp()-interval '15 minutes'),
    'reserved_cap',(select reserved_cap from werkstatt_ai_private.capacity where singleton)) into s;
  return s||jsonb_build_object('alarm',(s->>'proof_late')::bigint>0 or (s->>'throttle_late')::bigint>0
    or (s->>'reserved_stuck')::bigint>0
    or coalesce((s->>'reserved')::bigint>=(s->>'reserved_cap')::bigint,false));
end $$;
revoke all on function werkstatt_ai_private.maintain(integer) from public,anon,authenticated,service_role;

-- Same transaction-local DDL authority as 0028 and 0029.
grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
create or replace function public.wai_mock_v1(p_body text,p_mac text) returns jsonb
language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout='2s' as $$
declare
  u uuid := werkstatt_ai_private.request_actor();
  bad constant jsonb := '{"error":"invalid"}';
  denied constant jsonb := '{"code":"DENIED"}';
  disabled constant jsonb := '{"code":"DISABLED"}';
  limited constant jsonb := '{"code":"LIMIT"}';
  expected bytea;
  b jsonb; l jsonb; c text; rid uuid; op text; expiry timestamptz;
  prior text; quota jsonb; amount integer; charged integer; period_start date;
  g werkstatt_ai_private.budget%rowtype;
  t werkstatt_ai_private.budget%rowtype;
  counts record;
  k werkstatt_ai_private.capacity%rowtype;
  n uuid;
  s integer;
  used integer[];
  claimed boolean := false;
begin
  if u is null or p_body is null or octet_length(p_body)>1024 or p_mac is null
     or octet_length(p_mac)<>64 or p_mac !~ '^[a-f0-9]{64}$' then return bad; end if;
  select extensions.hmac(convert_to(p_body,'UTF8'),material,'sha256') into expected
    from werkstatt_ai_private.signer where singleton;
  -- Compare hashes of the tags, never expose a prefix oracle for the real tag.
  if expected is null or sha256(expected)<>sha256(decode(p_mac,'hex')) then return bad; end if;
  b := p_body::jsonb;
  if b->>'actor' is distinct from u::text or b->>'v' is distinct from '1' then return bad; end if;
  expiry := to_timestamp((b->>'exp')::bigint);
  c := b->>'company'; rid := (b->>'id')::uuid; op := b->>'op'; l := b->'lease';
  n := (b->>'nonce')::uuid;
  if expiry is null or expiry<=clock_timestamp() or expiry>clock_timestamp()+interval '20 seconds'
     or n is null or c is null or c !~ '^[A-Za-z0-9_-]{1,64}$'
     or op is null or op not in ('admit','usage','status','reserve','settle')
     or (op in ('status','reserve','settle') and rid is null) then return bad; end if;
  -- Settlement closes work that was already admitted. It never waits for the
  -- capacity row, a nonce slot or the reservation lock, also after revocation.
  -- Only a real transition stores its nonce, so open reservations bound these rows.
  if op='settle' then
    if exists(select from werkstatt_ai_private.proof where actor=u and nonce=n) then return bad; end if;
    charged := (b->>'actual')::integer;
    update werkstatt_ai_private.request set actual=charged,finished_at=clock_timestamp(),
      state=case when charged is null then 'uncertain' else 'settled' end
      where actor=u and company_id=c and request_id=rid and state='reserved'
      returning state into prior;
    if prior is not null then
      insert into werkstatt_ai_private.proof values(u,n,expiry,0) on conflict do nothing;
      if not found then raise exception 'replay'; end if;
    elsif exists(select from werkstatt_ai_private.proof where actor=u and nonce=n) then return bad;
    end if;
    if expiry<=clock_timestamp() then raise exception 'expired'; end if;
    return jsonb_strip_nulls(jsonb_build_object('state',prior));
  end if;
  -- Without the capacity row nothing below runs and nothing is written. The table
  -- lock of this read stays until commit, so the limits cannot change meanwhile.
  select * into k from werkstatt_ai_private.capacity where singleton;
  if not found then return disabled; end if;
  -- Do not allocate a new proof row for every excess authenticated poll.
  if op='admit' and exists(select from werkstatt_ai_private.throttle where actor=u
      and hits=40 and started>clock_timestamp()-interval '60 seconds') then
    return '{"accepted":false}';
  end if;
  -- Every live nonce holds one of proof_cap slots. A slot is claimed with a lock
  -- kept until commit and checked again under it, so parallel calls cannot exceed
  -- the ceiling. Nobody waits: a slot in use is skipped. The search is bounded to
  -- 128 slots beyond the visible ones, more parallel calls of one actor get LIMIT.
  used := array(select slot from werkstatt_ai_private.proof where actor=u and slot>0 and expires>clock_timestamp());
  for s in select i from generate_series(1,least(k.proof_cap,cardinality(used)+128)) i where i<>all(used)
  loop
    if pg_try_advisory_xact_lock(hashtextextended(u::text||':'||s,30)) then
      perform 1 from werkstatt_ai_private.proof where actor=u and slot=s and expires>clock_timestamp();
      claimed := not found;
      exit when claimed;
    end if;
  end loop;
  if not claimed then return limited; end if;
  insert into werkstatt_ai_private.proof values(u,n,expiry,s) on conflict do nothing;
  if not found or expiry<=clock_timestamp() then return bad; end if;
  -- One sweeper at a time, bounded batches, every actor. Expired nonces stay one
  -- minute longer than their validity. No caller waits for another sweeper, and
  -- the sweeper skips throttle rows that are in use.
  if pg_try_advisory_xact_lock(1463896393,29) then
    delete from werkstatt_ai_private.proof where ctid in (select ctid from werkstatt_ai_private.proof
      where expires<=clock_timestamp()-interval '1 minute' order by expires limit 200);
    delete from werkstatt_ai_private.throttle where ctid in (select ctid from werkstatt_ai_private.throttle
      where started<=clock_timestamp()-interval '1 day' order by started limit 200 for update skip locked);
  end if;

  if op='admit' then
    insert into werkstatt_ai_private.throttle as r(actor,hits) values(u,1)
      on conflict(actor) do update set
        started=case when r.started<=excluded.started-interval '60 seconds' then excluded.started else r.started end,
        hits=case when r.started<=excluded.started-interval '60 seconds' then 1 else r.hits+1 end
      where r.hits<40 or r.started<=excluded.started-interval '60 seconds';
    if not found then return '{"accepted":false}'; end if;
    -- All workers and actors share this window. The row lock orders concurrent calls.
    update werkstatt_ai_private.capacity as w set
        started=case when w.started<=clock_timestamp()-interval '60 seconds' then clock_timestamp() else w.started end,
        hits=case when w.started<=clock_timestamp()-interval '60 seconds' then 1 else w.hits+1 end
      where w.singleton and (w.hits<w.admit_cap or w.started<=clock_timestamp()-interval '60 seconds');
    return jsonb_build_object('accepted',found);
  end if;
  for pass in 1..2 loop
    if public.wp_member_role(c) is null or public.wp_staff_can(c,'workshop') is not true then return denied; end if;
    if pass=2 then
      perform 1 from werkstatt_ai_private.entitlement where company_id=c and active
        and plan='pilot_mock' and expires_at>clock_timestamp() for share;
    else
      perform 1 from werkstatt_ai_private.entitlement where company_id=c and active
        and plan='pilot_mock' and expires_at>clock_timestamp();
    end if;
    if not found then return denied; end if;
    period_start := date_trunc('month',clock_timestamp() at time zone 'Europe/Berlin')::date;
    if pass=1 then
      select * into t from werkstatt_ai_private.budget where period=period_start and scope=c and enabled;
      if not found then return disabled; end if;
    elsif g.period<>period_start then return disabled;
    end if;
    if op in ('usage','status') then
      perform 1 from werkstatt_ai_private.budget where period=period_start and scope='' and enabled;
      if not found then return disabled; end if;
      select jsonb_build_object('used',count(*),'limit',t.turn_cap,'percent',
        least(100,floor(100*greatest(count(*)::numeric/t.turn_cap,
          coalesce(sum(coalesce(actual,reserved)),0)::numeric/t.cap))))
        into quota from werkstatt_ai_private.request where company_id=c and period=period_start;
      if op='usage' then return jsonb_build_object('quota',quota); end if;
      select state into prior from werkstatt_ai_private.request where actor=u and company_id=c and request_id=rid;
      return jsonb_build_object('quota',quota,'state',coalesce(prior,'missing'));
    end if;

    amount := case l->>'model' when 'gpt-6-luna' then 2640 when 'gpt-6.1-terra' then 26384
      when 'gpt-6.2-sol' then 52768 end;
    if amount is null or amount is distinct from (l->>'amount')::integer
       or l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;
    select fingerprint into prior from werkstatt_ai_private.request where actor=u and company_id=c and request_id=rid;
    if found then return jsonb_build_object('code',case when prior=l->>'fingerprint'
        then 'DUPLICATE' else 'CONFLICT' end); end if;
    select count(*) filter(where actor=u and created_at>clock_timestamp()-interval '1 minute') recent,
      count(*) filter(where actor=u and state='reserved') busy,
      count(*) filter(where company_id=c and state='reserved') active into counts
      from werkstatt_ai_private.request where (actor=u and created_at>statement_timestamp()-interval '1 minute')
        or (state='reserved' and (actor=u or company_id=c));
    if counts.recent>=10 or counts.busy>=2 or counts.active>=8 then return limited; end if;
    if pass=1 then
      -- The ceiling spans accounting periods, the budget rows do not. This lock
      -- orders all reservations.
      perform pg_advisory_xact_lock(1463896393,30);
      select * into g from werkstatt_ai_private.budget where period=period_start and scope='' and enabled for update;
      if not found then return disabled; end if;
      select * into t from werkstatt_ai_private.budget where period=g.period and scope=c and enabled for update;
      if not found then return denied; end if;
    end if;
  end loop;
  select count(*) turns,count(*) filter(where company_id=c) used,
    coalesce(sum(coalesce(actual,reserved)),0) total,
    coalesce(sum(coalesce(actual,reserved)) filter(where company_id=c),0) cost into counts
    from werkstatt_ai_private.request where period=g.period;
  if counts.turns>=g.turn_cap or counts.used>=t.turn_cap or counts.total+amount>g.cap
      or counts.cost+amount>t.cap then return limited; end if;
  -- Ordered by the reservation lock above, for all workshops and periods.
  if (select count(*) from werkstatt_ai_private.request where state='reserved')>=k.reserved_cap
    then return limited; end if;
  if expiry<=clock_timestamp() or g.period<>date_trunc('month',clock_timestamp() at time zone 'Europe/Berlin')::date
    then return bad; end if;
  insert into werkstatt_ai_private.request(company_id,actor,request_id,fingerprint,period,model,tariff,reserved)
    values(c,u,rid,l->>'fingerprint',g.period,l->>'model',l->>'tariff',amount);
  return '{"state":"new"}';
end $$;

reset role;
revoke create on schema public from wai_rpc_owner;
revoke wai_rpc_owner from current_user;

-- GRANT/REVOKE can warn without applying. Roll back on missing privileges or
-- broader effective access. PG16+ may retain the creator's admin-only entry.
create function werkstatt_ai_private.verify_0030() returns void
language plpgsql security invoker set search_path=pg_catalog as $$
declare
  owner_id oid := 'wai_rpc_owner'::regrole;
  endpoint oid := 'public.wai_mock_v1(text,text)'::regprocedure;
  helper oid := 'werkstatt_ai_private.request_actor()'::regprocedure;
  app text;
  tab record;
  col record;
  allow_insert boolean;
  allow_update boolean;
begin
  if exists(select from pg_roles where oid=owner_id and
      (rolsuper or rolcanlogin or rolbypassrls or rolinherit or rolcreaterole or rolcreatedb or rolreplication))
    or exists(select from pg_auth_members where member=owner_id or
      (roleid=owner_id and (member<>current_user::regrole or not admin_option or set_option or inherit_option)))
    or not exists(select from pg_proc where oid=endpoint and proowner=owner_id and prosecdef)
    or not exists(select from pg_proc where oid=helper and not prosecdef)
    or exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where p.oid in (helper,endpoint) and a.grantee<>p.proowner
        and (a.is_grantable or a.grantee<>case when p.oid=helper then owner_id else 'authenticated'::regrole end))
    or has_any_column_privilege(owner_id,'public.company_memberships','select,insert,update,references')
    or has_schema_privilege(owner_id,'extensions','create')
    or not has_schema_privilege(owner_id,'werkstatt_ai_private','usage')
    or not has_schema_privilege(owner_id,'extensions','usage')
    or not has_schema_privilege(owner_id,'public','usage')
    or has_schema_privilege(owner_id,'public','create')
    or has_schema_privilege(owner_id,'werkstatt_ai_private','create')
    or not has_function_privilege(owner_id,helper,'execute')
    or not has_function_privilege(owner_id,'public.wp_member_role(text)','execute')
    or not has_function_privilege(owner_id,'public.wp_staff_can(text,text)','execute')
    or not has_function_privilege(owner_id,'extensions.hmac(bytea,bytea,text)','execute')
    or has_function_privilege(owner_id,'werkstatt_ai_private.quarantine_reserved(text,uuid,uuid,text)','execute')
    or not has_function_privilege(owner_id,'pg_catalog.pg_try_advisory_xact_lock(integer,integer)','execute')
    or (select count(*) from pg_class where relnamespace='werkstatt_ai_private'::regnamespace and relkind='r')<>7
    or has_function_privilege(owner_id,'werkstatt_ai_private.maintain(integer)','execute')
    or has_function_privilege(owner_id,'werkstatt_ai_private.capacity_guard()','execute')
    or has_function_privilege(owner_id,'werkstatt_ai_private.capacity_fit()','execute')
    or (select count(*) from pg_trigger where tgrelid='werkstatt_ai_private.capacity'::regclass
      and not tgisinternal and tgenabled='O')<>2
  then raise exception 'Unexpected WAI definer privileges'; end if;
  -- Permissive policies are combined with OR. Pin the complete set, not single rules.
  if (select array_agg(tablename||'.'||policyname||'.'||cmd order by (tablename||'.'||policyname) collate "C")
      from pg_policies where schemaname='werkstatt_ai_private') is distinct from array[
      'budget.budget_lock.ALL','capacity.capacity_count.UPDATE','capacity.capacity_read.SELECT',
      'entitlement.grant_lock.ALL','proof.proof_add.INSERT','proof.proof_own.SELECT','proof.sweep.DELETE',
      'proof.sweep_read.SELECT','request.ledger_read.SELECT','request.ledger_reserve.INSERT',
      'request.ledger_settle.UPDATE','signer.signing_read.SELECT','throttle.rate_add.INSERT',
      'throttle.rate_count.UPDATE','throttle.rate_own.SELECT','throttle.stale_lock.UPDATE',
      'throttle.stale_read.SELECT','throttle.stale_sweep.DELETE']
    or exists(select from pg_policies where schemaname='werkstatt_ai_private'
      and (permissive<>'PERMISSIVE' or roles<>array['wai_rpc_owner']::name[]))
  then raise exception 'Unexpected WAI policies'; end if;
  -- Verify effective column access, including table-level grants and PUBLIC.
  for tab in select oid,relname,relrowsecurity,relowner from pg_class
    where relnamespace='werkstatt_ai_private'::regnamespace and relkind='r'
  loop
    if not tab.relrowsecurity or tab.relowner=owner_id
      or not has_table_privilege(owner_id,tab.oid,'select')
      or has_table_privilege(owner_id,tab.oid,'delete')<>(tab.relname in ('proof','throttle'))
      or has_table_privilege(owner_id,tab.oid,'truncate,trigger,references')
      or has_table_privilege(owner_id,tab.oid,'select with grant option,delete with grant option')
    then raise exception 'Unexpected WAI table privileges'; end if;
    for col in select attnum,attname from pg_attribute
      where attrelid=tab.oid and attnum>0 and not attisdropped
    loop
      allow_insert := tab.relname='proof'
        or (tab.relname='throttle' and col.attname in ('actor','hits'))
        or (tab.relname='request' and col.attname in
          ('company_id','actor','request_id','fingerprint','period','model','tariff','reserved'));
      allow_update := (tab.relname='budget' and col.attname='enabled')
        or (tab.relname='entitlement' and col.attname='active')
        or (tab.relname in ('throttle','capacity') and col.attname in ('started','hits'))
        or (tab.relname='request' and col.attname in ('state','finished_at','actual'));
      if has_column_privilege(owner_id,tab.oid,col.attnum,'insert')<>allow_insert
        or has_column_privilege(owner_id,tab.oid,col.attnum,'update')<>allow_update
        or has_column_privilege(owner_id,tab.oid,col.attnum,'references,insert with grant option,update with grant option,select with grant option')
      then raise exception 'Unexpected WAI column privileges'; end if;
    end loop;
  end loop;
  foreach app in array array['anon','authenticated','service_role'] loop
    if has_schema_privilege(app,'werkstatt_ai_private','usage,create')
      or exists(select from pg_class t where relnamespace='werkstatt_ai_private'::regnamespace
        and relkind='r' and (has_table_privilege(app,t.oid,'delete,truncate,trigger')
          or has_any_column_privilege(app,t.oid,'select,insert,update,references')))
      or has_function_privilege(app,helper,'execute')
      or has_function_privilege(app,'werkstatt_ai_private.maintain(integer)','execute')
      or has_function_privilege(app,'werkstatt_ai_private.capacity_guard()','execute')
      or has_function_privilege(app,'werkstatt_ai_private.capacity_fit()','execute')
      or has_function_privilege(app,endpoint,'execute')<>(app='authenticated')
    then raise exception 'Unexpected WAI API privileges'; end if;
  end loop;
end $$;
revoke all on function werkstatt_ai_private.verify_0030() from public,anon,authenticated,service_role;
select werkstatt_ai_private.verify_0030();
drop function werkstatt_ai_private.verify_0030();
commit;
