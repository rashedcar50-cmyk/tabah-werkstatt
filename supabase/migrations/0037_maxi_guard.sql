-- Review of 23.12.2026: the server measures and limits by itself, not the page.
--  * the length of a conversation comes from the clock of the database, the page may only correct it by 20 seconds;
--  * a conversation holds its minutes from the start, so that two at once cannot use the same minutes;
--  * a further step belongs to a paid request of the same person, at most ten per wish and thirty per conversation;
--  * every package month has its own money limit; without a package nothing runs; staff only when the package says so;
--  * reap() finds conversations that nobody ended, asks the function maxi-voice to hang up, and settles them;
--  * package_open() and package_change() write package, permission and monthly budgets together.
-- Nothing here sells or bills. The schedule for reap() and tidy() is 0038.
begin;
alter table werkstatt_ai_private.package drop constraint package_pkey, add primary key (company_id, starts);
-- Money limit of one package month in micro-dollar, below the net price: Text 13 $, Pro 22 $, Live 48 $.
alter table werkstatt_ai_private.package add column cap bigint check (cap between 0 and 1000000000), add column staff boolean not null default false;
-- The two packages that run already belong to the owner's own test and keep the 100 $ that he set.
update werkstatt_ai_private.package set cap = 100000000;
alter table werkstatt_ai_private.package alter column cap set not null;

-- live_id: name of the session at the provider, needed to hang up. beat_at: last sign of life of the page.
-- parent: the request that a further step belongs to.
alter table werkstatt_ai_private.request
  add column live_id text check (live_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  add column beat_at timestamptz,
  add column parent uuid;
-- A step that cost more than its reservation is recorded with its real cost.
alter table werkstatt_ai_private.request drop constraint request_check, add constraint request_actual_check check (actual between 0 and 5000000);
create index on werkstatt_ai_private.request(actor, parent) where parent is not null;
grant insert (parent, seconds), update (live_id, beat_at) on werkstatt_ai_private.request to wai_rpc_owner;
create policy ledger_beat on werkstatt_ai_private.request for update to wai_rpc_owner
  using (actor = werkstatt_ai_private.request_actor() and state = 'reserved' and tariff = 'voice-2026-12-23-v1')
  with check (actor = werkstatt_ai_private.request_actor() and state = 'reserved' and tariff = 'voice-2026-12-23-v1');
-- Further steps count as turns of the month, so the old ceiling of 2000 would stop a full package.
alter table werkstatt_ai_private.budget drop constraint budget_turn_cap_check,
  add constraint budget_turn_cap_check check (turn_cap > 0 and (scope = '' or turn_cap <= 20000));

-- Cost of a conversation: 0.05 $ per minute, at least the 15 seconds of the opening, and one lookup per two minutes.
create function werkstatt_ai_private.voice_cost(p_seconds integer) returns integer
language sql immutable security invoker set search_path = pg_catalog as $$
  select ceil(greatest(15, p_seconds) * 50000 / 60.0)::integer + p_seconds / 120 * 15000
$$;
revoke all on function werkstatt_ai_private.voice_cost(integer) from public, anon, authenticated, service_role;
grant execute on function werkstatt_ai_private.voice_cost(integer) to wai_rpc_owner;

-- The package month that runs now, else the latest one. A running conversation counts with all minutes it may use.
create or replace function werkstatt_ai_private.package_state(p_company text) returns jsonb
language sql stable security invoker set search_path = pg_catalog as $$
  select jsonb_build_object('plan', p.plan, 'from', p.starts, 'to', p.ends,
    'open', clock_timestamp() >= p.starts and clock_timestamp() < p.ends,
    'requests', u.requests, 'request_limit', case p.plan when 'text' then 300 else 600 end + p.extra_requests,
    'seconds', u.seconds, 'second_limit', (case p.plan when 'live' then 300 else 0 end + p.extra_minutes) * 60,
    'cost', u.cost, 'cap', p.cap, 'staff', p.staff)
  from (
    select * from werkstatt_ai_private.package where company_id = p_company
    order by (clock_timestamp() >= starts and clock_timestamp() < ends) desc, starts desc limit 1
  ) p
  cross join lateral (
    select count(*) filter (where r.actual is distinct from 0 and r.tariff in ('mock-2026-12-20-v1', 'web-2026-12-23-v1')) as requests,
      coalesce(sum(coalesce(r.seconds, least(600, ceil(extract(epoch from coalesce(r.finished_at, clock_timestamp()) - r.created_at)))))
        filter (where r.actual is distinct from 0 and r.tariff = 'voice-2026-12-23-v1'), 0)::integer as seconds,
      coalesce(sum(coalesce(r.actual, r.reserved)), 0)::bigint as cost
    from werkstatt_ai_private.request r
    where r.company_id = p.company_id and r.created_at >= p.starts and r.created_at < p.ends
  ) u
$$;
-- The page needs no money figures.
create or replace function public.maxi_package(p_company text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null or p_company is null or public.wp_member_role(p_company) is null then return null; end if;
  return werkstatt_ai_private.package_state(p_company) - 'cost' - 'cap'
    || (select jsonb_build_object('full', s.cost >= s.cap) from jsonb_to_record(werkstatt_ai_private.package_state(p_company)) as s(cost bigint, cap bigint));
end $$;

-- Same method as 0032, 0034 and 0036: exact places of the known body change.
grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
do $patch$
declare
  target regprocedure := 'public.wai_mock_v1(text,text)'::regprocedure;
  body text := (select prosrc from pg_proc where oid = target);
  olds constant text[] := array[
    $old$op not in ('admit','usage','status','reserve','settle')$old$,
    $old$(op in ('status','reserve','settle') and rid is null)$old$,
    $old$  -- Settlement closes work that was already admitted. It never waits for the$old$,
    $old$set actual=charged,finished_at=clock_timestamp(),
      seconds=least((b->>'seconds')::integer,3600,ceil(extract(epoch from clock_timestamp()-created_at))::integer),$old$,
    $old$    select fingerprint into prior from werkstatt_ai_private.request where actor=u and company_id=c and request_id=rid;
    if found then$old$,
    $old$  if quota is not null then
    if not (quota->>'open')::boolean then return '{"code":"PACKAGE_EXPIRED"}'; end if;$old$,
    $old$(quota->>'seconds')::integer<60 then return '{"code":"PACKAGE_FULL"}'$old$,
    $old$  insert into werkstatt_ai_private.request(company_id,actor,request_id,fingerprint,period,model,tariff,reserved)
    values(c,u,rid,l->>'fingerprint',g.period,l->>'model',l->>'tariff',amount);
  return jsonb_strip_nulls(jsonb_build_object('state','new','seconds',
    case when l->>'tariff'='voice-2026-12-23-v1' then least(600,(quota->>'second_limit')::integer-(quota->>'seconds')::integer) end));$old$];
  news constant text[] := array[
    $new$op not in ('admit','usage','status','reserve','settle','beat')$new$,
    $new$(op in ('status','reserve','settle','beat') and rid is null)$new$,
    $new$  -- A running conversation (0037): its name at the provider once, then signs of life of the page.
  -- Without an answer the page knows that the server has ended it.
  if op='beat' then
    update werkstatt_ai_private.request set live_id=coalesce(live_id,l->>'live'),
      beat_at=case when l->>'live' is null then clock_timestamp() else beat_at end
      where actor=u and company_id=c and request_id=rid and state='reserved' and tariff='voice-2026-12-23-v1'
      returning state into prior;
    return jsonb_strip_nulls(jsonb_build_object('state',prior));
  end if;
  -- Settlement closes work that was already admitted. It never waits for the$new$,
    $new$set finished_at=clock_timestamp(),
      -- The clock of the server decides the length of a conversation, the page corrects it by 20 seconds at most.
      seconds=case when tariff='voice-2026-12-23-v1' and charged is distinct from 0 then greatest(0,least((b->>'seconds')::integer,elapsed),elapsed-20)
        else least((b->>'seconds')::integer,elapsed) end,
      actual=case when tariff='voice-2026-12-23-v1' and charged>0
        then least(reserved,greatest(charged,werkstatt_ai_private.voice_cost(greatest(0,least((b->>'seconds')::integer,elapsed),elapsed-20)))) else charged end,$new$,
    $new$    -- A further step needs its wish: paid, recent, of the same person, and not without end.
    if l->>'tariff'='step-2026-12-23-v1' then
      if l->>'parent' is null then return limited; end if;
      select tariff into prior from werkstatt_ai_private.request where actor=u and company_id=c and request_id=(l->>'parent')::uuid
        and tariff in ('web-2026-12-23-v1','voice-2026-12-23-v1') and actual is distinct from 0
        and created_at>clock_timestamp()-interval '20 minutes';
      if not found then return limited; end if;
      s := case prior when 'voice-2026-12-23-v1' then 30 else 10 end;
      if (select count(*) from werkstatt_ai_private.request where actor=u and parent=(l->>'parent')::uuid)>=s then return limited; end if;
    end if;
    select fingerprint into prior from werkstatt_ai_private.request where actor=u and company_id=c and request_id=rid;
    if found then$new$,
    $new$  if quota is null then return '{"code":"PACKAGE_MISSING"}';
  else
    if not (quota->>'open')::boolean then return '{"code":"PACKAGE_EXPIRED"}'; end if;
    if not (quota->>'staff')::boolean and public.wp_member_role(c) not in ('developer','manager') then return denied; end if;
    if (quota->>'cost')::bigint+amount>(quota->>'cap')::bigint then return '{"code":"PACKAGE_FULL"}'; end if;$new$,
    -- The page then says that the minutes are used up, questions go on.
    $new$(quota->>'seconds')::integer<60 then return '{"code":"PACKAGE_MINUTES"}'$new$,
    $new$  if l->>'tariff'='voice-2026-12-23-v1' then s := least(600,(quota->>'second_limit')::integer-(quota->>'seconds')::integer); else s := null; end if;
  insert into werkstatt_ai_private.request(company_id,actor,request_id,fingerprint,period,model,tariff,reserved,parent,seconds)
    values(c,u,rid,l->>'fingerprint',g.period,l->>'model',l->>'tariff',amount,(l->>'parent')::uuid,s);
  return jsonb_strip_nulls(jsonb_build_object('state','new','seconds',s));$new$];
begin
  if md5(body) <> 'efbd4b9bbe34a24ef2e5820159e31706' then raise exception 'wai_mock_v1 is not the version of 0036'; end if;
  for i in 1..array_length(olds, 1) loop
    if length(body) - length(replace(body, olds[i], '')) <> length(olds[i]) then raise exception 'place % is not unique', i; end if;
    body := replace(body, olds[i], news[i]);
  end loop;
  -- The seconds since the reservation, never more than an hour.
  body := replace(body, 'elapsed', 'least(3600,ceil(extract(epoch from clock_timestamp()-created_at))::integer)');
  execute 'create or replace function public.wai_mock_v1(p_body text,p_mac text) returns jsonb '
    || 'language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout=''2s'' as '
    || quote_literal(body);
end $patch$;
reset role;
revoke create on schema public from wai_rpc_owner;
revoke wai_rpc_owner from current_user;

-- Where reap() reports. One row, written by the operator: the address of maxi-voice and the public key of the project.
create table werkstatt_ai_private.reaper (
  singleton boolean primary key default true check (singleton),
  url text not null check (url ~ '^https://[a-z]{20}\.supabase\.co/functions/v1/maxi-voice$'),
  public_key text not null check (length(public_key) between 20 and 400)
);
alter table werkstatt_ai_private.reaper enable row level security;
revoke all on werkstatt_ai_private.reaper from public, anon, authenticated, service_role;

-- Ends what nobody ended: longer than granted, or no sign of life for 100 seconds from a page that gives signs.
-- First the provider is asked to hang up, at least a minute later the time is charged.
create function werkstatt_ai_private.reap() returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare
  ids jsonb; body text; mac text; r werkstatt_ai_private.reaper%rowtype; done integer; asked integer := 0;
begin
  select jsonb_agg(live_id) into ids from (
    select live_id from werkstatt_ai_private.request
    where state = 'reserved' and tariff = 'voice-2026-12-23-v1' and live_id is not null
      and clock_timestamp() > least(created_at + make_interval(secs => coalesce(seconds, 600) + 15), beat_at + interval '100 seconds')
    order by created_at limit 20) x;
  select * into r from werkstatt_ai_private.reaper where singleton;
  if ids is not null and found and to_regproc('net.http_post') is not null then
    body := jsonb_build_object('op', 'hangup', 'ids', ids, 'exp', floor(extract(epoch from clock_timestamp()))::bigint + 60)::text;
    select encode(extensions.hmac(convert_to(body, 'UTF8'), material, 'sha256'), 'hex') into mac from werkstatt_ai_private.signer where singleton;
    execute 'select net.http_post(url := $1, body := $2, headers := $3)' using r.url,
      jsonb_build_object('action', 'hangup', 'p_body', body, 'p_mac', mac),
      jsonb_build_object('Content-Type', 'application/json', 'apikey', r.public_key, 'Authorization', 'Bearer ' || r.public_key);
    asked := jsonb_array_length(ids);
  end if;
  update werkstatt_ai_private.request q set state = 'settled', finished_at = clock_timestamp(), seconds = x.length,
    actual = least(q.reserved, werkstatt_ai_private.voice_cost(x.length))
  from (
    select ctid as row_id, least(coalesce(seconds, 600), ceil(extract(epoch from coalesce(beat_at + interval '45 seconds' - created_at, interval '600 seconds'))))::integer as length
    from werkstatt_ai_private.request
    where state = 'reserved' and tariff = 'voice-2026-12-23-v1'
      and clock_timestamp() > least(created_at + make_interval(secs => coalesce(seconds, 600) + 15), beat_at + interval '100 seconds') + interval '60 seconds'
    for update skip locked) x
  where q.ctid = x.row_id;
  get diagnostics done = row_count;
  return jsonb_build_object('asked', asked, 'settled', done);
end $$;
revoke all on function werkstatt_ai_private.reap() from public, anon, authenticated, service_role;

-- Every day: conversations older than 90 days go, also in workshops where nobody writes any more, and old nonces.
create function werkstatt_ai_private.tidy() returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare
  n integer; m integer;
begin
  delete from public.maxi_log where at < now() - interval '90 days';
  get diagnostics n = row_count;
  delete from werkstatt_ai_private.report where created_at < now() - interval '180 days';
  get diagnostics m = row_count;
  return jsonb_build_object('log', n, 'report', m) || werkstatt_ai_private.maintain(1000);
end $$;
revoke all on function werkstatt_ai_private.tidy() from public, anon, authenticated, service_role;

-- Opens one or more package months. Without a start it follows the running one, so a renewal never cuts days off.
create function werkstatt_ai_private.package_open(p_company text, p_plan text, p_by uuid, p_months integer default 1, p_start timestamptz default null)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
  first timestamptz := coalesce(p_start, greatest(clock_timestamp(), (select max(ends) from werkstatt_ai_private.package where company_id = p_company)));
  last timestamptz; money bigint := case p_plan when 'text' then 13000000 when 'pro' then 22000000 when 'live' then 48000000 end;
  day date; missing text[] := '{}';
begin
  if p_months is null or p_months not between 1 and 12 or money is null or p_by is null then raise exception 'plan text, pro or live, 1 to 12 months' using errcode = '22023'; end if;
  if not exists (select from public.company_memberships where company_id = p_company and active) then raise exception 'no such workshop' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(1463896393, 37);
  last := (first at time zone 'Europe/Berlin' + make_interval(months => p_months)) at time zone 'Europe/Berlin';
  if exists (select from werkstatt_ai_private.package where company_id = p_company and starts < last and ends > first) then
    raise exception 'this time already has a package' using errcode = '23P01';
  end if;
  insert into werkstatt_ai_private.package(company_id, plan, starts, ends, cap)
    select p_company, p_plan, (first at time zone 'Europe/Berlin' + make_interval(months => i)) at time zone 'Europe/Berlin',
      (first at time zone 'Europe/Berlin' + make_interval(months => i + 1)) at time zone 'Europe/Berlin', money
    from generate_series(0, p_months - 1) i;
  insert into werkstatt_ai_private.entitlement(company_id, plan, active, expires_at, changed_by, reason)
    values (p_company, 'pilot_mock', true, last, p_by, 'renew')
    on conflict (company_id) do update set active = true, expires_at = greatest(entitlement.expires_at, excluded.expires_at),
      changed_by = excluded.changed_by, changed_at = clock_timestamp(), reason = excluded.reason;
  -- Two package months can meet in one calendar month. The package keeps the exact limit.
  for day in select generate_series(date_trunc('month', first at time zone 'Europe/Berlin'), last at time zone 'Europe/Berlin', interval '1 month')::date loop
    insert into werkstatt_ai_private.budget(scope, period, cap, turn_cap, enabled) values (p_company, day, 2 * money, 20000, true)
      on conflict (period, scope) do update set cap = greatest(budget.cap, excluded.cap), turn_cap = greatest(budget.turn_cap, excluded.turn_cap), enabled = true;
    -- The limit of the whole platform is set by the owner alone. Without it nothing runs in that month.
    if not exists (select from werkstatt_ai_private.budget where scope = '' and period = day and enabled) then missing := missing || day::text; end if;
  end loop;
  return jsonb_build_object('from', first, 'to', last, 'platform_budget_missing', missing);
end $$;
revoke all on function werkstatt_ai_private.package_open(text, text, uuid, integer, timestamptz) from public, anon, authenticated, service_role;

-- Changes the running month: another package at once, what is used stays used. Extras are added.
create function werkstatt_ai_private.package_change(p_company text, p_plan text default null, p_requests integer default 0, p_minutes integer default 0, p_staff boolean default null)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
begin
  update werkstatt_ai_private.package set plan = coalesce(p_plan, plan), staff = coalesce(p_staff, staff),
      extra_requests = extra_requests + p_requests, extra_minutes = extra_minutes + p_minutes,
      -- Extras bring their own money: 0.045 $ per request, 0.10 $ per minute with its lookups.
      cap = greatest(cap, case coalesce(p_plan, plan) when 'text' then 13000000 when 'pro' then 22000000 else 48000000 end)
        + p_requests * 45000::bigint + p_minutes * 100000::bigint, changed_at = clock_timestamp()
    where company_id = p_company and clock_timestamp() >= starts and clock_timestamp() < ends;
  if not found then raise exception 'no running package' using errcode = 'P0002'; end if;
  update werkstatt_ai_private.budget b set cap = greatest(b.cap, 2 * p.cap) from werkstatt_ai_private.package p
    where b.scope = p_company and p.company_id = p_company and clock_timestamp() >= p.starts and clock_timestamp() < p.ends
      and b.period >= date_trunc('month', p.starts at time zone 'Europe/Berlin')::date and b.period <= (p.ends at time zone 'Europe/Berlin')::date;
  return werkstatt_ai_private.package_state(p_company);
end $$;
revoke all on function werkstatt_ai_private.package_change(text, text, integer, integer, boolean) from public, anon, authenticated, service_role;

do $check$
declare
  p pg_proc%rowtype;
begin
  select * into p from pg_proc where oid = 'public.wai_mock_v1(text,text)'::regprocedure;
  if md5(p.prosrc) <> '52146488db2fba737dca747822313f0b' or not p.prosecdef or p.proowner <> 'wai_rpc_owner'::regrole
    or p.proconfig is distinct from array['search_path=pg_catalog','lock_timeout=2s']
    or not has_function_privilege('authenticated', p.oid, 'execute')
    or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')
    or has_schema_privilege('wai_rpc_owner', 'public', 'create')
    or exists(select from pg_auth_members where roleid = 'wai_rpc_owner'::regrole and (set_option or inherit_option))
    or has_function_privilege('authenticated', 'werkstatt_ai_private.package_state(text)', 'execute')
    or has_function_privilege('authenticated', 'werkstatt_ai_private.reap()', 'execute')
    or has_function_privilege('anon', 'public.maxi_package(text)', 'execute')
  then raise exception 'Unexpected WAI function after 0037: %', md5(p.prosrc); end if;
end $check$;
commit;
