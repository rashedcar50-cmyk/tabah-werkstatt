-- Review A4 of 24.12.2026.
-- D09: a conversation is never charged with more seconds than were granted, also when the page reports its end late.
-- D12: a scan request that names a workshop the person does not belong to is refused, not counted somewhere else.
-- D08: when asking the provider, conversations that are still open come before settled ones without proof.
-- D20: the two test packages are named by their workshop, not found by their amount.
begin;
update werkstatt_ai_private.package set test = (company_id in ('de', 'ws_864f885f6982e7cb'));

grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
do $patch$
declare
  target regprocedure := 'public.wai_mock_v1(text,text)'::regprocedure;
  body text := (select prosrc from pg_proc where oid = target);
  olds constant text[] := array[
    $old$seconds=case when tariff='voice-2026-12-23-v1' and charged is distinct from 0 then greatest(0,$old$,
    E'::integer)-5)\n        else least('];
  news constant text[] := array[
    $new$seconds=case when tariff='voice-2026-12-23-v1' and charged is distinct from 0 then least(coalesce(seconds,600),greatest(0,$new$,
    E'::integer)-5))\n        else least('];
begin
  if md5(body) <> 'd871e1f66dddf7de0010ea0329dc51bd' then raise exception 'wai_mock_v1 is not the version of 0043'; end if;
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

create or replace function public.consume_ocr(p_user uuid, p_hash text, p_company text) returns text
language plpgsql security definer set search_path = public as $$
declare
  r record; trial_company text; n integer; full_one boolean := false;
  -- The open workshop, when the person really belongs to it. Otherwise as before: the first one that may read.
  one text := (select m.company_id from public.company_memberships m where m.user_id = p_user and m.active and m.company_id = p_company);
  month_start timestamptz := date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';
begin
  -- A workshop is named and the person does not belong to it: nothing is read on anybody's account (review A4, D12).
  if p_company is not null and one is null then return 'denied'; end if;
  -- A member of a workshop that is not self-registered, or whose plan is "active".
  for r in select m.company_id, m.role, a.plan from public.company_memberships m
             left join public.workshop_access a on a.company_id = m.company_id
            where m.user_id = p_user and m.active and (one is null or m.company_id = one)
            order by case m.role when 'developer' then 0 else 1 end, m.company_id loop
    if r.plan is null or r.plan = 'active' then
      if r.role = 'developer' then return 'ok'; end if;
      -- One count at a time per workshop: two pictures at once cannot both be the 300th (review A2, B17).
      perform pg_advisory_xact_lock(hashtextextended('ocr:' || r.company_id, 0));
      -- The same picture again: not counted as a new one, but read five times a month at most, because every
      -- reading costs at the provider (review A2/A3, B19).
      if exists (select 1 from public.workshop_ocr_images where company_id = r.company_id and image_hash = p_hash and created_at >= month_start) then
        update public.workshop_ocr_images set reads = reads + 1 where company_id = r.company_id and image_hash = p_hash and reads < 5;
        if found then return 'ok'; end if;
        return 'repeat_limit';
      end if;
      select count(*) into n from public.workshop_ocr_images where company_id = r.company_id and created_at >= month_start;
      if n >= 300 then full_one := true; continue; end if;
      delete from public.workshop_ocr_images where company_id = r.company_id and created_at < now() - interval '100 days';
      insert into public.workshop_ocr_images (company_id, image_hash) values (r.company_id, p_hash)
        on conflict (company_id, image_hash) do update set created_at = now(), reads = 1;
      return 'ok';
    end if;
  end loop;
  if full_one then return 'month_limit'; end if;
  select m.company_id into trial_company
    from public.company_memberships m join public.workshop_access a on a.company_id = m.company_id
   where m.user_id = p_user and m.active and a.plan = 'trial' and a.trial_ends_at > now() and (one is null or m.company_id = one)
   order by a.trial_ends_at desc limit 1;
  if trial_company is null then
    if exists (select 1 from public.company_memberships m where m.user_id = p_user and m.active) then return 'locked'; end if;
    return 'denied';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ocr:' || trial_company, 0));
  if exists (select 1 from public.workshop_ocr_images where company_id = trial_company and image_hash = p_hash) then
    update public.workshop_ocr_images set reads = reads + 1 where company_id = trial_company and image_hash = p_hash and reads < 5;
    if found then return 'ok'; end if;
    return 'repeat_limit';
  end if;
  select count(*) into n from public.workshop_ocr_images where company_id = trial_company;
  if n >= 5 then return 'trial_limit'; end if;
  insert into public.workshop_ocr_images (company_id, image_hash) values (trial_company, p_hash) on conflict do nothing;
  return 'ok';
end $$;
revoke all on function public.consume_ocr(uuid, text, text) from public, anon, authenticated;
grant execute on function public.consume_ocr(uuid, text, text) to service_role;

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
        select live_id, (row_number() over (order by (state = 'reserved') desc, created_at) - 1) / 20 as part from werkstatt_ai_private.request
        where tariff = 'voice-2026-12-23-v1' and live_id is not null and hung_at is null
          and ((state = 'reserved' and clock_timestamp() > least(created_at + make_interval(secs => coalesce(seconds, 600)), coalesce(beat_at, created_at) + interval '100 seconds'))
            -- Settled without proof (review A3, C02): the money is closed, the question to the provider is not.
            or live_id in (select live_id from werkstatt_ai_private.reaper_open))
        -- Conversations that are still open come first, the long list of unproven old ones after them (review A4, D08).
        order by (state = 'reserved') desc, created_at limit 400) x group by part order by part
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
