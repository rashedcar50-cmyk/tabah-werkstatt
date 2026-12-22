-- Forward only, mock only. Requires pgcrypto in extensions. No keys provisioned.
begin;
create role wai_rpc_owner nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole;
grant wai_rpc_owner to current_user;
create table werkstatt_ai_private.signer (
  singleton boolean primary key default true check(singleton),
  material bytea not null check(octet_length(material)=32)
);
create table werkstatt_ai_private.proof (
  actor uuid not null, nonce uuid not null, expires timestamptz not null,
  primary key(actor,nonce)
);
create index on werkstatt_ai_private.proof(expires);
alter table werkstatt_ai_private.signer enable row level security;
alter table werkstatt_ai_private.proof enable row level security;
revoke all on all tables in schema werkstatt_ai_private from public,anon,authenticated,service_role;
grant usage on schema werkstatt_ai_private,auth,extensions,public to wai_rpc_owner;
grant execute on function auth.uid(), public.wp_member_role(text), public.wp_staff_can(text,text),
  extensions.hmac(bytea,bytea,text) to wai_rpc_owner;
grant select on werkstatt_ai_private.signer,werkstatt_ai_private.entitlement,werkstatt_ai_private.budget,
  werkstatt_ai_private.request,werkstatt_ai_private.throttle to wai_rpc_owner;
grant select,insert,delete on werkstatt_ai_private.proof to wai_rpc_owner;
grant update(active) on werkstatt_ai_private.entitlement to wai_rpc_owner;
grant update(enabled) on werkstatt_ai_private.budget to wai_rpc_owner;
grant insert(actor,hits),update(started,hits) on werkstatt_ai_private.throttle to wai_rpc_owner;
grant insert(company_id,actor,request_id,fingerprint,period,model,tariff,reserved),
  update(state,finished_at,actual) on werkstatt_ai_private.request to wai_rpc_owner;

create policy signing_read on werkstatt_ai_private.signer for select to wai_rpc_owner using(current_user='wai_rpc_owner' and auth.uid() is not null);
create policy consume on werkstatt_ai_private.proof for all to wai_rpc_owner
  using(actor=auth.uid()) with check(actor=auth.uid());
create policy budget_lock on werkstatt_ai_private.budget for all to wai_rpc_owner using(current_user='wai_rpc_owner' and auth.uid() is not null
    and (scope='' or public.wp_member_role(scope) is not null)) with check(false);
create policy grant_lock on werkstatt_ai_private.entitlement for all to wai_rpc_owner using(current_user='wai_rpc_owner' and auth.uid() is not null
    and public.wp_member_role(company_id) is not null) with check(false);
create policy ledger_read on werkstatt_ai_private.request for select to wai_rpc_owner using(current_user='wai_rpc_owner' and auth.uid() is not null);
create policy ledger_reserve on werkstatt_ai_private.request for insert to wai_rpc_owner
  with check(actor=auth.uid() and state='reserved');
create policy ledger_settle on werkstatt_ai_private.request for update to wai_rpc_owner
  using(actor=auth.uid() and state='reserved') with check(actor=auth.uid() and state in ('settled','uncertain'));
create policy rate_access on werkstatt_ai_private.throttle for all to wai_rpc_owner
  using(actor=auth.uid()) with check(actor=auth.uid());

create function public.wai_mock_v1(p_body text,p_mac text) returns jsonb
language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout='2s' as $$
declare
  u uuid := auth.uid();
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
  if expiry is null or expiry<=clock_timestamp() or expiry>clock_timestamp()+interval '20 seconds'
     or c is null or c !~ '^[A-Za-z0-9_-]{1,64}$'
     or op is null or op not in ('admit','usage','status','reserve','settle')
     or (op in ('status','reserve','settle') and rid is null) then return bad; end if;
  -- Do not allocate a new proof row for every excess authenticated poll.
  if op='admit' and exists(select from werkstatt_ai_private.throttle where actor=u
      and hits=40 and started>clock_timestamp()-interval '60 seconds') then
    return '{"accepted":false}';
  end if;
  delete from werkstatt_ai_private.proof where actor=u and expires<=clock_timestamp();
  insert into werkstatt_ai_private.proof values(u,(b->>'nonce')::uuid,expiry)
    on conflict do nothing;
  if not found or expiry<=clock_timestamp() then return bad; end if;

  if op='admit' then
    insert into werkstatt_ai_private.throttle as r(actor,hits) values(u,1)
      on conflict(actor) do update set
        started=case when r.started<=excluded.started-interval '60 seconds' then excluded.started else r.started end,
        hits=case when r.started<=excluded.started-interval '60 seconds' then 1 else r.hits+1 end
      where r.hits<40 or r.started<=excluded.started-interval '60 seconds';
    return jsonb_build_object('accepted',found);
  end if;
  -- Even after revocation account for already dispatched work. No new access.
  if op='settle' then
    charged := (b->>'actual')::integer;
    update werkstatt_ai_private.request set actual=charged,finished_at=clock_timestamp(),
      state=case when charged is null then 'uncertain' else 'settled' end
      where actor=u and company_id=c and request_id=rid and state='reserved'
      returning state into prior;
    if expiry<=clock_timestamp() then raise exception 'expired'; end if;
    return jsonb_strip_nulls(jsonb_build_object('state',prior));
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
  if expiry<=clock_timestamp() or g.period<>date_trunc('month',clock_timestamp() at time zone 'Europe/Berlin')::date
    then return bad; end if;
  insert into werkstatt_ai_private.request(company_id,actor,request_id,fingerprint,period,model,tariff,reserved)
    values(c,u,rid,l->>'fingerprint',g.period,l->>'model',l->>'tariff',amount);
  return '{"state":"new"}';
end $$;

grant create on schema public to wai_rpc_owner;
alter function public.wai_mock_v1(text,text) owner to wai_rpc_owner;
revoke create on schema public from wai_rpc_owner;
revoke all on function public.wai_mock_v1(text,text) from public,anon,authenticated,service_role;
grant execute on function public.wai_mock_v1(text,text) to authenticated;
revoke wai_rpc_owner from current_user;
commit;
