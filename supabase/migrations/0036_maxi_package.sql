-- Maxi packages (owner 23.12.2026): Text 300 requests, Pro 600 requests or photos, Live 600 and 300 minutes of
-- conversation, for one month from the day it starts. Counted and refused here, in the same step that reserves the
-- money. One request is one wish of the user: the further steps of the same wish (tariff step-...) count as money
-- only, and what costs nothing does not count. A workshop without a row has no package, only its money limit.
-- Rows are written by the platform owner in the database. Nothing here sells or bills.
begin;
create table werkstatt_ai_private.package (
  company_id     text primary key check (company_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  plan           text not null check (plan in ('text', 'pro', 'live')),
  starts         timestamptz not null default clock_timestamp(),
  ends           timestamptz not null,
  extra_requests integer not null default 0 check (extra_requests between 0 and 100000),
  extra_minutes  integer not null default 0 check (extra_minutes between 0 and 100000),
  changed_at     timestamptz not null default clock_timestamp(),
  check (ends > starts)
);
alter table werkstatt_ai_private.package enable row level security;
revoke all on werkstatt_ai_private.package from public, anon, authenticated, service_role;
grant select on werkstatt_ai_private.package to wai_rpc_owner;
create policy package_read on werkstatt_ai_private.package for select to wai_rpc_owner
  using (current_user = 'wai_rpc_owner' and werkstatt_ai_private.request_actor() is not null);

-- Length of a conversation as the device reported it, never longer than the time the server saw.
alter table werkstatt_ai_private.request add column seconds integer check (seconds between 0 and 3600);
grant update (seconds) on werkstatt_ai_private.request to wai_rpc_owner;

-- What the package holds and what is used. A running conversation counts with the time so far, an unreported one with
-- at most ten minutes. No row: null.
create function werkstatt_ai_private.package_state(p_company text) returns jsonb
language sql stable security invoker set search_path = pg_catalog as $$
  select jsonb_build_object('plan', p.plan, 'from', p.starts, 'to', p.ends,
    'open', clock_timestamp() >= p.starts and clock_timestamp() < p.ends,
    'requests', u.requests, 'request_limit', case p.plan when 'text' then 300 else 600 end + p.extra_requests,
    'seconds', u.seconds, 'second_limit', (case p.plan when 'live' then 300 else 0 end + p.extra_minutes) * 60)
  from werkstatt_ai_private.package p
  cross join lateral (
    select count(*) filter (where r.tariff in ('mock-2026-12-20-v1', 'web-2026-12-23-v1')) as requests,
      coalesce(sum(coalesce(r.seconds, least(600, ceil(extract(epoch from coalesce(r.finished_at, clock_timestamp()) - r.created_at)))))
        filter (where r.tariff = 'voice-2026-12-23-v1'), 0)::integer as seconds
    from werkstatt_ai_private.request r
    where r.company_id = p.company_id and r.created_at >= p.starts and r.created_at < p.ends and r.actual is distinct from 0
  ) u
  where p.company_id = p_company
$$;
revoke all on function werkstatt_ai_private.package_state(text) from public, anon, authenticated, service_role;
grant execute on function werkstatt_ai_private.package_state(text) to wai_rpc_owner;

-- For the page: every member of the workshop sees the state, nobody else.
create function public.maxi_package(p_company text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null or p_company is null or public.wp_member_role(p_company) is null then return null; end if;
  return werkstatt_ai_private.package_state(p_company);
end $$;
revoke all on function public.maxi_package(text) from public, anon, authenticated, service_role;
grant execute on function public.maxi_package(text) to authenticated;

-- Same method as 0032 and 0034: three exact places of the known body change.
grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
do $patch$
declare
  target regprocedure := 'public.wai_mock_v1(text,text)'::regprocedure;
  body text := (select prosrc from pg_proc where oid = target);
  olds constant text[] := array[
    $old$set actual=charged,finished_at=clock_timestamp(),$old$,
    $old$    elsif l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;$old$,
    $old$  return '{"state":"new"}';$old$,
    $old$  -- Ordered by the reservation lock above, for all workshops and periods.$old$];
  news constant text[] := array[
    $new$set actual=charged,finished_at=clock_timestamp(),
      seconds=least((b->>'seconds')::integer,3600,ceil(extract(epoch from clock_timestamp()-created_at))::integer),$new$,
    $new$    elsif l->>'tariff'='step-2026-12-23-v1' and l->>'model'='gpt-6.1-terra' then amount := 150000;
    elsif l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;$new$,
    $new$  return jsonb_strip_nulls(jsonb_build_object('state','new','seconds',
    case when l->>'tariff'='voice-2026-12-23-v1' then least(600,(quota->>'second_limit')::integer-(quota->>'seconds')::integer) end));$new$,
    $new$  -- The package of the workshop (0036). The budget rows are locked above, so parallel calls cannot pass it.
  quota := werkstatt_ai_private.package_state(c);
  if quota is not null then
    if not (quota->>'open')::boolean then return '{"code":"PACKAGE_EXPIRED"}'; end if;
    if l->>'tariff'='voice-2026-12-23-v1' then
      if (quota->>'second_limit')::integer=0 then return '{"code":"PACKAGE_MISSING"}'; end if;
      if (quota->>'second_limit')::integer-(quota->>'seconds')::integer<60 then return '{"code":"PACKAGE_FULL"}'; end if;
    elsif quota->>'plan'='text' and (l->>'tariff'='dictation-2026-12-23-v1' or l->>'photo'='true') then
      return '{"code":"PACKAGE_MISSING"}';
    elsif l->>'tariff' in ('mock-2026-12-20-v1','web-2026-12-23-v1')
        and (quota->>'requests')::integer>=(quota->>'request_limit')::integer then return '{"code":"PACKAGE_FULL"}';
    end if;
  end if;
  -- Ordered by the reservation lock above, for all workshops and periods.$new$];
begin
  if md5(body) <> 'bff5843502abe45e2794858f6a48f147' then raise exception 'wai_mock_v1 is not the version of 0034'; end if;
  for i in 1..array_length(olds, 1) loop
    if length(body) - length(replace(body, olds[i], '')) <> length(olds[i]) then raise exception 'place % is not unique', i; end if;
    body := replace(body, olds[i], news[i]);
  end loop;
  execute 'create or replace function public.wai_mock_v1(p_body text,p_mac text) returns jsonb '
    || 'language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout=''2s'' as '
    || quote_literal(body);
end $patch$;
reset role;
revoke create on schema public from wai_rpc_owner;
revoke wai_rpc_owner from current_user;
-- Same owner, same rights, new body. Anything else rolls back.
do $check$
declare
  p pg_proc%rowtype;
begin
  select * into p from pg_proc where oid = 'public.wai_mock_v1(text,text)'::regprocedure;
  if md5(p.prosrc) <> 'efbd4b9bbe34a24ef2e5820159e31706' or not p.prosecdef or p.proowner <> 'wai_rpc_owner'::regrole
    or p.proconfig is distinct from array['search_path=pg_catalog','lock_timeout=2s']
    or not has_function_privilege('authenticated', p.oid, 'execute')
    or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')
    or has_schema_privilege('wai_rpc_owner', 'public', 'create')
    or exists(select from pg_auth_members where roleid = 'wai_rpc_owner'::regrole and (set_option or inherit_option))
    or has_table_privilege('authenticated', 'werkstatt_ai_private.package', 'select')
    or has_function_privilege('authenticated', 'werkstatt_ai_private.package_state(text)', 'execute')
    or has_function_privilege('anon', 'public.maxi_package(text)', 'execute')
  then raise exception 'Unexpected WAI function after 0036: %', md5(p.prosrc); end if;
end $check$;
commit;
