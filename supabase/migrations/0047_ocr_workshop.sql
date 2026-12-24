-- Review A2/A3 of 24.12.2026. B06: the picture is counted for the workshop that is open on the device. B19: the same
-- picture is read at most five times a month, because every reading is paid at the provider.
begin;
alter table public.workshop_ocr_images add column reads integer not null default 1;
create function public.consume_ocr(p_user uuid, p_hash text, p_company text) returns text
language plpgsql security definer set search_path = public as $$
declare
  r record; trial_company text; n integer; full_one boolean := false;
  -- The open workshop, when the person really belongs to it. Otherwise as before: the first one that may read.
  one text := (select m.company_id from public.company_memberships m where m.user_id = p_user and m.active and m.company_id = p_company);
  month_start timestamptz := date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';
begin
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
-- Functions deployed before this migration call the short form.
create or replace function public.consume_ocr(p_user uuid, p_hash text) returns text
language sql security definer set search_path = public as $$ select public.consume_ocr(p_user, p_hash, null) $$;
revoke all on function public.consume_ocr(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_ocr(uuid, text) to service_role;
commit;
