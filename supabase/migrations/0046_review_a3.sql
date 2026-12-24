-- Review A3 of 24.12.2026.
-- C01: a document is changed only through workshop_docs_put, which checks the version. A direct update, as devices
--   before 1.78.65 did it, is refused. Clashes of the journal are kept in the account (kind 'clash'), not on one device.
-- C02: a conversation that was settled without proof stays on the list and the provider is asked on, until it
--   confirms or a day has passed.
-- C04: of the staff the owner sees how often Maxi was used, not when (owner 24.12.2026: the number only).
begin;
create or replace function public.workshop_docs_stamp() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and coalesce(current_setting('wp.docs_put', true), '') <> '1' then
    raise exception 'documents are changed with workshop_docs_put' using errcode = '42501';
  end if;
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  new.rev := case when tg_op = 'UPDATE' then old.rev + 1 else 1 end;
  return new;
end $$;
revoke all on function public.workshop_docs_stamp() from public, anon, authenticated;
create or replace function public.workshop_docs_put(p_company text, p_kind text, p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare r jsonb; v bigint; done jsonb := '[]'::jsonb; refused jsonb := '[]'::jsonb;
begin
  perform set_config('wp.docs_put', '1', true);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'rows' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v := null;
    if coalesce((r->>'rev')::bigint, 0) = 0 then
      insert into public.workshop_docs (company_id, kind, id, data, deleted)
        values (p_company, p_kind, r->>'id', coalesce(r->'data', '{}'::jsonb), coalesce((r->>'deleted')::boolean, false))
        on conflict (company_id, kind, id) do nothing returning rev into v;
    else
      update public.workshop_docs set data = coalesce(r->'data', '{}'::jsonb), deleted = coalesce((r->>'deleted')::boolean, false)
        where company_id = p_company and kind = p_kind and id = r->>'id' and rev = (r->>'rev')::bigint returning rev into v;
    end if;
    if v is null then refused := refused || jsonb_build_array(r->>'id');
    else done := done || jsonb_build_array(jsonb_build_object('id', r->>'id', 'rev', v)); end if;
  end loop;
  return jsonb_build_object('done', done, 'refused', refused);
end $$;
revoke all on function public.workshop_docs_put(text, text, jsonb) from public, anon;
grant execute on function public.workshop_docs_put(text, text, jsonb) to authenticated;

alter table public.workshop_docs drop constraint workshop_docs_kind_check,
  add constraint workshop_docs_kind_check check (kind in ('estimates', 'journal', 'articles', 'prefs', 'clash'));
create or replace function public.workshop_doc_can(p_company text, p_kind text) returns boolean
language sql stable security invoker set search_path = pg_catalog as $$
  select case p_kind
    when 'estimates' then public.wp_staff_can(p_company, 'billing')
    when 'articles' then public.wp_staff_can(p_company, 'billing')
    when 'journal' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    when 'clash' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    else false end
$$;

drop function public.maxi_log_counts(text);
create function public.maxi_log_counts(p_company text)
returns table (user_id uuid, user_name text, entries bigint)
language sql stable security definer set search_path = pg_catalog as $$
  select l.user_id, max(l.user_name), count(*) from public.maxi_log l
   where l.company_id = p_company and l.at > now() - interval '30 days' and public.wp_staff_can(p_company, 'admin')
   group by l.user_id order by count(*) desc
$$;
revoke all on function public.maxi_log_counts(text) from public, anon;
grant execute on function public.maxi_log_counts(text) to authenticated;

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
  -- Proven at last: off the operator's list. After a day the provider has ended any session by itself.
  delete from werkstatt_ai_private.reaper_open o
    where o.at < clock_timestamp() - interval '24 hours'
       or exists (select from werkstatt_ai_private.request q where q.live_id = o.live_id and q.hung_at is not null);
  -- 2. Ask for every conversation that is overdue and not proven to be over: 20 per message.
  select * into r from werkstatt_ai_private.reaper where singleton;
  if found and net_ok then
    for ids in
      select jsonb_agg(live_id) from (
        select live_id, (row_number() over (order by created_at) - 1) / 20 as part from werkstatt_ai_private.request
        where tariff = 'voice-2026-12-23-v1' and live_id is not null and hung_at is null
          and ((state = 'reserved' and clock_timestamp() > least(created_at + make_interval(secs => coalesce(seconds, 600)), coalesce(beat_at, created_at) + interval '100 seconds'))
            -- Settled without proof (review A3, C02): the money is closed, the question to the provider is not.
            or live_id in (select live_id from werkstatt_ai_private.reaper_open))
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

commit;
