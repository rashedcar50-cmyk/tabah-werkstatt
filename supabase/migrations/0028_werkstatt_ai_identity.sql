-- Forward from 0027. PostgREST supplies the verified top-level claims.
-- No direct Auth schema access or application role membership for the RPC owner.
begin;
create function werkstatt_ai_private.request_actor() returns uuid
language plpgsql stable security invoker set search_path=pg_catalog as $$
declare
  claims jsonb;
  subject text;
  legacy text := nullif(current_setting('request.jwt.claim.sub',true),'');
begin
  claims := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
  subject := claims->>'sub';
  if claims->>'role' is distinct from 'authenticated'
    or jsonb_typeof(claims->'sub') is distinct from 'string'
    or subject !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or (legacy is not null and legacy<>subject) then return null; end if;
  return subject::uuid;
exception when invalid_text_representation then return null;
end $$;
revoke all on function werkstatt_ai_private.request_actor() from public,anon,authenticated,service_role;
grant execute on function werkstatt_ai_private.request_actor() to wai_rpc_owner;

alter policy signing_read on werkstatt_ai_private.signer using(current_user='wai_rpc_owner' and werkstatt_ai_private.request_actor() is not null);
alter policy consume on werkstatt_ai_private.proof
  using(actor=werkstatt_ai_private.request_actor()) with check(actor=werkstatt_ai_private.request_actor());
alter policy budget_lock on werkstatt_ai_private.budget using(current_user='wai_rpc_owner' and werkstatt_ai_private.request_actor() is not null
    and (scope='' or public.wp_member_role(scope) is not null)) with check(false);
alter policy grant_lock on werkstatt_ai_private.entitlement using(current_user='wai_rpc_owner' and werkstatt_ai_private.request_actor() is not null
    and public.wp_member_role(company_id) is not null) with check(false);
alter policy ledger_read on werkstatt_ai_private.request using(current_user='wai_rpc_owner' and werkstatt_ai_private.request_actor() is not null);
alter policy ledger_reserve on werkstatt_ai_private.request
  with check(actor=werkstatt_ai_private.request_actor() and state='reserved');
alter policy ledger_settle on werkstatt_ai_private.request
  using(actor=werkstatt_ai_private.request_actor() and state='reserved') with check(actor=werkstatt_ai_private.request_actor() and state in ('settled','uncertain'));
alter policy rate_access on werkstatt_ai_private.throttle
  using(actor=werkstatt_ai_private.request_actor()) with check(actor=werkstatt_ai_private.request_actor());

-- Only the existing owner can replace the function. Transaction-local DDL
-- authority for the migration administrator, never inherited by the definer.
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

reset role;
revoke create on schema public from wai_rpc_owner;
revoke wai_rpc_owner from current_user;

-- GRANT/REVOKE can warn without applying. Roll back on missing privileges or
-- broader effective access. PG16+ may retain the creator's admin-only entry.
create function werkstatt_ai_private.verify_0028() returns void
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
  then raise exception 'Unexpected WAI definer privileges'; end if;
  -- Verify effective column access, including table-level grants and PUBLIC.
  for tab in select oid,relname,relrowsecurity,relowner from pg_class
    where relnamespace='werkstatt_ai_private'::regnamespace and relkind='r'
  loop
    if not tab.relrowsecurity or tab.relowner=owner_id
      or not has_table_privilege(owner_id,tab.oid,'select')
      or has_table_privilege(owner_id,tab.oid,'delete')<>(tab.relname='proof')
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
        or (tab.relname='throttle' and col.attname in ('started','hits'))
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
      or has_function_privilege(app,endpoint,'execute')<>(app='authenticated')
    then raise exception 'Unexpected WAI API privileges'; end if;
  end loop;
end $$;
revoke all on function werkstatt_ai_private.verify_0028() from public,anon,authenticated,service_role;
select werkstatt_ai_private.verify_0028();
drop function werkstatt_ai_private.verify_0028();
commit;
