-- The workshop owner sees what each person asked Maxi, the answers, the web sources and the photos (owner 23.12.2026).
-- Everyone sees the own entries. Nobody changes an entry, the owner may remove one, and all of them go after 90 days.
begin;
create table public.maxi_log (
  id          uuid primary key default gen_random_uuid(),
  company_id  text not null,
  at          timestamptz not null default now(),
  user_id     uuid not null,
  user_name   text not null default '',
  channel     text not null constraint maxi_log_channel check (channel in ('text', 'voice', 'photo', 'work')),
  question    text not null default '' constraint maxi_log_question check (length(question) <= 4000),
  answer      text not null default '' constraint maxi_log_answer check (length(answer) <= 12000),
  sources     jsonb not null default '[]'::jsonb
    constraint maxi_log_sources check (jsonb_typeof(sources) = 'array' and pg_column_size(sources) <= 20000),
  photo       text constraint maxi_log_photo check (photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and length(photo) <= 600000),
  has_photo   boolean generated always as (photo is not null) stored
);
create index maxi_log_company_at on public.maxi_log (company_id, at desc);
create index maxi_log_company_user_at on public.maxi_log (company_id, user_id, at desc);
alter table public.maxi_log enable row level security;
revoke all on public.maxi_log from public, anon, authenticated;
grant select, insert, delete on public.maxi_log to authenticated;
create policy maxi_log_read on public.maxi_log for select to authenticated
  using (public.wp_staff_can(company_id, 'admin') or (user_id = auth.uid() and public.wp_member_role(company_id) is not null));
create policy maxi_log_add on public.maxi_log for insert to authenticated
  with check (user_id = auth.uid() and public.wp_member_role(company_id) is not null);
create policy maxi_log_remove on public.maxi_log for delete to authenticated
  using (public.wp_staff_can(company_id, 'admin'));

-- Who and when always come from the server. Every new entry clears what is older than 90 days in the same workshop.
create function public.maxi_log_who() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.at := now();
  select m.display_name into new.user_name from public.company_memberships m
   where m.company_id = new.company_id and m.user_id = auth.uid() and m.active
   order by case m.role when 'developer' then 0 when 'manager' then 1 else 2 end limit 1;
  if coalesce(new.user_name, '') = '' then
    select u.email into new.user_name from auth.users u where u.id = auth.uid();
  end if;
  new.user_name := left(coalesce(new.user_name, ''), 120);
  if public.wp_member_role(new.company_id) is not null then
    delete from public.maxi_log where company_id = new.company_id and at < now() - interval '90 days';
  end if;
  return new;
end $$;
revoke all on function public.maxi_log_who() from public, anon, authenticated;
create trigger maxi_log_who before insert on public.maxi_log for each row execute function public.maxi_log_who();
commit;
