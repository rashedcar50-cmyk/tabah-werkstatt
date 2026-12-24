-- Review A2 of 24.12.2026.
-- B02/B03: a conversation is settled when the provider has confirmed that it is over, not because time has passed.
--   The database asks for every overdue conversation (not only the first 20), reads the answer of the function and
--   goes on asking. Only after 15 minutes without proof it settles and notes the name for the operator.
-- B10: the first sign of life is the registration of the conversation. B11: asked when the granted time is over, the
--   routine runs every 20 seconds. B12: the page corrects the length by 5 seconds at most. B14: never longer than the
--   package runs. B15/B16: the money limit follows package and extras exactly, test packages are marked as such.
-- B26: reservations that nobody closed are charged in full after 15 minutes.
begin;
alter table werkstatt_ai_private.request add column hung_at timestamptz;
create table werkstatt_ai_private.reaper_ask (
  id bigint primary key,
  asked_at timestamptz not null default clock_timestamp()
);
create table werkstatt_ai_private.reaper_open (
  live_id text primary key,
  at timestamptz not null default clock_timestamp()
);
alter table werkstatt_ai_private.reaper_ask enable row level security;
alter table werkstatt_ai_private.reaper_open enable row level security;
revoke all on werkstatt_ai_private.reaper_ask, werkstatt_ai_private.reaper_open from public, anon, authenticated, service_role;

alter table werkstatt_ai_private.package add column test boolean not null default false;
-- The two workshops of the owner's own test run with the wide limit of 100 $ (decision of 23.12.2026).
update werkstatt_ai_private.package set test = true where cap = 100000000;

create or replace function werkstatt_ai_private.package_change(p_company text, p_plan text default null, p_requests integer default 0, p_minutes integer default 0, p_staff boolean default null)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
begin
  update werkstatt_ai_private.package set plan = coalesce(p_plan, plan), staff = coalesce(p_staff, staff),
      extra_requests = extra_requests + p_requests, extra_minutes = extra_minutes + p_minutes,
      -- The limit of the package plus the money of all extras: 0.045 $ per request, 0.10 $ per minute with its lookups.
      cap = case when test then cap else
        case coalesce(p_plan, plan) when 'text' then 13000000 when 'pro' then 22000000 else 48000000 end
        + (extra_requests + p_requests) * 45000::bigint + (extra_minutes + p_minutes) * 100000::bigint end,
      changed_at = clock_timestamp()
    where company_id = p_company and clock_timestamp() >= starts and clock_timestamp() < ends;
  if not found then raise exception 'no running package' using errcode = 'P0002'; end if;
  update werkstatt_ai_private.budget b set cap = greatest(b.cap, 2 * p.cap) from werkstatt_ai_private.package p
    where b.scope = p_company and p.company_id = p_company and clock_timestamp() >= p.starts and clock_timestamp() < p.ends
      and b.period >= date_trunc('month', p.starts at time zone 'Europe/Berlin')::date and b.period <= (p.ends at time zone 'Europe/Berlin')::date;
  return werkstatt_ai_private.package_state(p_company);
end $$;
revoke all on function werkstatt_ai_private.package_change(text, text, integer, integer, boolean) from public, anon, authenticated, service_role;

grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
do $patch$
declare
  target regprocedure := 'public.wai_mock_v1(text,text)'::regprocedure;
  body text := (select prosrc from pg_proc where oid = target);
  olds constant text[] := array[
    $old$beat_at=case when l->>'live' is null then clock_timestamp() else beat_at end$old$,
    $old$s := least(600,(quota->>'second_limit')::integer-(quota->>'seconds')::integer);$old$];
  news constant text[] := array[
    $new$beat_at=clock_timestamp()$new$,
    $new$s := least(600,(quota->>'second_limit')::integer-(quota->>'seconds')::integer,
      greatest(1,floor(extract(epoch from (quota->>'to')::timestamptz-clock_timestamp()))::integer));$new$];
  five constant text := '::integer)-20)';
begin
  if md5(body) <> '52146488db2fba737dca747822313f0b' then raise exception 'wai_mock_v1 is not the version of 0037'; end if;
  for i in 1..array_length(olds, 1) loop
    if length(body) - length(replace(body, olds[i], '')) <> length(olds[i]) then raise exception 'place % is not unique', i; end if;
    body := replace(body, olds[i], news[i]);
  end loop;
  if length(body) - length(replace(body, five, '')) <> 2 * length(five) then raise exception 'the correction of the page is not where it was'; end if;
  body := replace(body, five, '::integer)-5)');
  execute 'create or replace function public.wai_mock_v1(p_body text,p_mac text) returns jsonb '
    || 'language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout=''2s'' as '
    || quote_literal(body);
end $patch$;
reset role;
revoke create on schema public from wai_rpc_owner;
revoke wai_rpc_owner from current_user;

create or replace function werkstatt_ai_private.reap() returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare
  ids jsonb; body text; mac text; r werkstatt_ai_private.reaper%rowtype; a record; ask bigint; n integer;
  asked integer := 0; proven integer := 0; done integer := 0; unproven integer := 0; stuck integer := 0;
  net_ok boolean := to_regproc('net.http_post') is not null and to_regclass('net._http_response') is not null;
begin
  -- 1. What the function answered to earlier questions: these conversations are over at the provider.
  if net_ok then
    for a in execute 'select q.id, r.status_code, r.content from werkstatt_ai_private.reaper_ask q join net._http_response r on r.id = q.id' loop
      begin
        if a.status_code = 200 then
          update werkstatt_ai_private.request set hung_at = clock_timestamp()
            where hung_at is null and tariff = 'voice-2026-12-23-v1'
              and live_id in (select jsonb_array_elements_text(a.content::jsonb -> 'ended'));
          get diagnostics n = row_count;
          proven := proven + n;
        end if;
      exception when others then null; -- an answer that is no list proves nothing
      end;
      delete from werkstatt_ai_private.reaper_ask where id = a.id;
    end loop;
  end if;
  delete from werkstatt_ai_private.reaper_ask where asked_at < clock_timestamp() - interval '10 minutes';
  -- 2. Ask for every conversation that is overdue and not proven to be over: 20 per message.
  select * into r from werkstatt_ai_private.reaper where singleton;
  if found and net_ok then
    for ids in
      select jsonb_agg(live_id) from (
        select live_id, (row_number() over (order by created_at) - 1) / 20 as part from werkstatt_ai_private.request
        where state = 'reserved' and tariff = 'voice-2026-12-23-v1' and live_id is not null and hung_at is null
          and clock_timestamp() > least(created_at + make_interval(secs => coalesce(seconds, 600)), coalesce(beat_at, created_at) + interval '100 seconds')
        order by created_at limit 400) x group by part order by part
    loop
      body := jsonb_build_object('op', 'hangup', 'ids', ids, 'exp', floor(extract(epoch from clock_timestamp()))::bigint + 60)::text;
      select encode(extensions.hmac(convert_to(body, 'UTF8'), material, 'sha256'), 'hex') into mac from werkstatt_ai_private.signer where singleton;
      execute 'select net.http_post(url := $1, body := $2, headers := $3)' into ask using r.url,
        jsonb_build_object('action', 'hangup', 'p_body', body, 'p_mac', mac),
        jsonb_build_object('Content-Type', 'application/json', 'apikey', r.public_key, 'Authorization', 'Bearer ' || r.public_key);
      insert into werkstatt_ai_private.reaper_ask(id) values (ask) on conflict do nothing;
      asked := asked + jsonb_array_length(ids);
    end loop;
  end if;
  -- 3. Without proof for 15 minutes: noted for the operator, then settled like the others.
  insert into werkstatt_ai_private.reaper_open(live_id)
    select live_id from werkstatt_ai_private.request
    where state = 'reserved' and tariff = 'voice-2026-12-23-v1' and live_id is not null and hung_at is null
      and clock_timestamp() > least(created_at + make_interval(secs => coalesce(seconds, 600)), coalesce(beat_at, created_at) + interval '100 seconds') + interval '15 minutes'
    on conflict do nothing;
  get diagnostics unproven = row_count;
  -- Charged until the provider confirmed, at most until 45 seconds after the last sign of life and never more than granted.
  update werkstatt_ai_private.request q set state = 'settled', finished_at = clock_timestamp(), seconds = x.length,
    actual = least(q.reserved, werkstatt_ai_private.voice_cost(x.length))
  from (
    select ctid as row_id, least(coalesce(seconds, 600), greatest(15, ceil(extract(epoch from
        least(coalesce(hung_at, clock_timestamp()), coalesce(beat_at, created_at) + interval '45 seconds') - created_at))))::integer as length
    from werkstatt_ai_private.request
    where state = 'reserved' and tariff = 'voice-2026-12-23-v1' and live_id is not null
      and (hung_at is not null or live_id in (select live_id from werkstatt_ai_private.reaper_open))
    for update skip locked) x
  where q.ctid = x.row_id;
  get diagnostics done = row_count;
  -- 4. Anything else that nobody closed (B26): unclear work stays charged, a conversation that never got a name
  --    counts with the 15 seconds of its opening.
  update werkstatt_ai_private.request set state = 'settled', finished_at = clock_timestamp(), actual = reserved,
      seconds = case when tariff = 'voice-2026-12-23-v1' then 15 else seconds end
    where state = 'reserved' and (tariff <> 'voice-2026-12-23-v1' or live_id is null) and created_at < clock_timestamp() - interval '15 minutes';
  get diagnostics stuck = row_count;
  return jsonb_build_object('asked', asked, 'proven', proven, 'settled', done, 'unproven', unproven, 'stuck', stuck);
end $$;
revoke all on function werkstatt_ai_private.reap() from public, anon, authenticated, service_role;

-- Every 20 seconds where the routine is scheduled (0038), so a conversation ends at most 20 seconds after its time.
do $schedule$
begin
  if to_regclass('cron.job') is not null then
    execute $q$ select cron.schedule('maxi-reap', '20 seconds', 'select werkstatt_ai_private.reap()') from cron.job where jobname = 'maxi-reap' $q$;
  end if;
end $schedule$;
commit;
