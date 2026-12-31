-- Working rules of a workshop (owner 31.12.2026): closing time, hours of a working day, leave per year.
--  * Whoever is still clocked in at closing time is clocked out by the server at exactly that time (Europe/Berlin),
--    also when no device is open. The entry is marked kind = 'auto', the owner can correct it.
--  * Every workshop sets its own rules; without a row nothing is closed and nothing is counted.
--  * leave_from: first day the hours balance counts for an employee, so nobody loses days from before he was switched on.
begin;
alter table public.wp_employees add column if not exists leave_from date;
update public.wp_employees set leave_from = '2027-01-01' where leave_days is not null and leave_from is null;

create table if not exists public.workshop_work_rules (
  company_id text primary key,
  closes     time not null,
  day_hours  numeric not null check (day_hours > 0 and day_hours <= 24),
  leave_days numeric not null check (leave_days between 0 and 366),
  updated_at timestamptz not null default now()
);
alter table public.workshop_work_rules enable row level security;
revoke all on public.workshop_work_rules from anon, authenticated;
grant select, insert, update on public.workshop_work_rules to authenticated;
drop policy if exists "wp rules read" on public.workshop_work_rules;
drop policy if exists "wp rules add" on public.workshop_work_rules;
drop policy if exists "wp rules change" on public.workshop_work_rules;
drop policy if exists wp_trial_lock on public.workshop_work_rules;
create policy "wp rules read" on public.workshop_work_rules for select to authenticated using (public.wp_member_role(company_id) is not null);
create policy "wp rules add" on public.workshop_work_rules for insert to authenticated with check (public.wp_staff_can(company_id, 'admin'));
create policy "wp rules change" on public.workshop_work_rules for update to authenticated
  using (public.wp_staff_can(company_id, 'admin')) with check (public.wp_staff_can(company_id, 'admin'));
create policy wp_trial_lock on public.workshop_work_rules as restrictive for all to authenticated
  using (not public.wp_workshop_locked(company_id)) with check (not public.wp_workshop_locked(company_id));

-- Closing time on the day a shift began; null without a rule or when the shift began after closing time.
create or replace function public.wp_closing_at(p_company text, p_start timestamptz) returns timestamptz
language sql stable set search_path = public as $$
  select x.at from (select ((p_start at time zone 'Europe/Berlin')::date + r.closes) at time zone 'Europe/Berlin' as at
                      from public.workshop_work_rules r where r.company_id = p_company) x
   where x.at > p_start
$$;
revoke all on function public.wp_closing_at(text, timestamptz) from public, anon;
grant execute on function public.wp_closing_at(text, timestamptz) to authenticated;

-- As before (times come from the server); new: a person cannot book an end after closing time for a shift from before it.
create or replace function public.wp_time_clock_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is not null and not public.wp_staff_can(new.company_id, 'admin') then
    if tg_op = 'INSERT' then
      new.start_at := now(); new.work_date := (now() at time zone 'Europe/Berlin')::date; new.end_at := null;
    else
      new.start_at := old.start_at; new.work_date := old.work_date; new.employee_id := old.employee_id;
      new.end_at := least(now(), public.wp_closing_at(old.company_id, old.start_at));   -- least() ignores null
    end if;
  end if;
  return new;
end $$;

create or replace function public.wp_close_shifts() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.wp_time_entries t
     set end_at = public.wp_closing_at(t.company_id, t.start_at), kind = 'auto'
   where t.kind = 'clock' and t.end_at is null and t.start_at > now() - interval '60 days'
     and public.wp_closing_at(t.company_id, t.start_at) <= now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.wp_close_shifts() from public, anon, authenticated;

-- Every minute. A database without pg_cron keeps the function for the operator.
do $schedule$
begin
  if to_regclass('cron.job') is not null then
    execute $q$ select cron.schedule('wp-close-shifts', '* * * * *', 'select public.wp_close_shifts()') $q$;
  end if;
end $schedule$;
commit;
