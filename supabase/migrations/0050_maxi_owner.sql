-- Maxi packages from the page "Werkstätten" (owner 26.12.2026: "I switch Maxi on and set the package the customer
-- chose, I control everything"). Until now a package was a row written by hand in the database.
-- One function for the server function workshop-admin, which has checked the caller; the function checks him again.
--   state: the package of every workshop, with what is used and what it may cost.
--   open:  no running package: opens p_months months (package_open). A running one: changes it at once
--          (package_change) and adds p_months further months when asked. Staff switch and test limit for running and
--          coming months. p_cap null keeps the limit, 0 = the limit of the package, else a test limit in millionths
--          of a dollar. Always leaves the permission and the monthly budgets complete, so a package row written by
--          hand is repaired by saving it once.
--   stop:  ends the running month now, removes the coming months, suspends the permission. What was used stays.
begin;
create function public.maxi_owner(p_by uuid, p_action text, p_company text default null, p_plan text default null,
  p_months integer default 0, p_staff boolean default null, p_cap bigint default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  running boolean; last timestamptz; day date; missing text[] := '{}';
  was werkstatt_ai_private.package;
begin
  if p_by is null or not exists (select from public.company_memberships
      where user_id = p_by and company_id = 'de' and role = 'developer' and active) then
    raise exception 'platform owner only' using errcode = '42501';
  end if;
  if p_action = 'state' then
    return coalesce((select jsonb_object_agg(x.c, werkstatt_ai_private.package_state(x.c) || jsonb_build_object('months', x.n, 'test', x.t))
      from (select company_id as c, count(*) filter (where ends > clock_timestamp()) as n,
          coalesce(bool_or(test) filter (where clock_timestamp() >= starts and clock_timestamp() < ends), false) as t
        from werkstatt_ai_private.package group by company_id) x), '{}'::jsonb);
  end if;
  if p_action is null or p_action not in ('open', 'stop') or p_company is null or p_company !~ '^[A-Za-z0-9_-]{1,64}$' then
    raise exception 'action open or stop, with a workshop' using errcode = '22023';
  end if;
  if not exists (select from public.company_memberships where company_id = p_company) then
    raise exception 'no such workshop' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(1463896393, 50);
  select * into was from werkstatt_ai_private.package where company_id = p_company and clock_timestamp() >= starts and clock_timestamp() < ends
    order by starts desc limit 1;
  running := found;

  if p_action = 'stop' then
    update werkstatt_ai_private.package set ends = clock_timestamp(), changed_at = clock_timestamp()
      where company_id = p_company and clock_timestamp() >= starts and clock_timestamp() < ends;
    delete from werkstatt_ai_private.package where company_id = p_company and starts > clock_timestamp();
    update werkstatt_ai_private.entitlement set active = false, changed_by = p_by, changed_at = clock_timestamp(), reason = 'suspend'
      where company_id = p_company;
    return jsonb_build_object('state', werkstatt_ai_private.package_state(p_company), 'stopped', running);
  end if;

  if p_plan is not null and p_plan not in ('text', 'pro', 'live') then raise exception 'plan text, pro or live' using errcode = '22023'; end if;
  if p_cap is not null and p_cap <> 0 and p_cap not between 1000000 and 100000000 then raise exception 'test limit 1 to 100 dollars' using errcode = '22023'; end if;
  p_months := coalesce(p_months, 0);
  if p_months not between 0 and 12 or (not running and (p_months = 0 or p_plan is null)) then
    raise exception 'a new package needs a plan and 1 to 12 months' using errcode = '22023';
  end if;
  if p_months > 0 then
    perform werkstatt_ai_private.package_open(p_company, coalesce(p_plan, was.plan), p_by, p_months);
  end if;
  -- Running and coming months alike: the customer has one package. Months added now take over the staff switch and
  -- the test limit of the running one unless the owner says otherwise.
  update werkstatt_ai_private.package set plan = coalesce(p_plan, plan), staff = coalesce(p_staff, was.staff, staff),
      test = case when p_cap is not null then p_cap > 0 else coalesce(was.test, test) end,
      cap = case when p_cap > 0 then p_cap
          when p_cap is null and coalesce(was.test, test) then coalesce(was.cap, cap)
          else case coalesce(p_plan, plan) when 'text' then 13000000 when 'pro' then 22000000 else 48000000 end
            + extra_requests * 45000::bigint + extra_minutes * 100000::bigint end,
      changed_at = clock_timestamp()
    where company_id = p_company and ends > clock_timestamp();
  select max(ends) into last from werkstatt_ai_private.package where company_id = p_company;
  insert into werkstatt_ai_private.entitlement(company_id, plan, active, expires_at, changed_by, reason)
    values (p_company, 'pilot_mock', true, last, p_by, 'renew')
    on conflict (company_id) do update set active = true, expires_at = greatest(entitlement.expires_at, excluded.expires_at),
      changed_by = excluded.changed_by, changed_at = clock_timestamp(), reason = excluded.reason;
  for day in select generate_series(date_trunc('month', clock_timestamp() at time zone 'Europe/Berlin'), last at time zone 'Europe/Berlin', interval '1 month')::date loop
    insert into werkstatt_ai_private.budget(scope, period, cap, turn_cap, enabled)
      select p_company, day, 2 * max(cap), 20000, true from werkstatt_ai_private.package where company_id = p_company and ends > clock_timestamp()
      on conflict (period, scope) do update set cap = greatest(budget.cap, excluded.cap), turn_cap = greatest(budget.turn_cap, excluded.turn_cap), enabled = true;
    -- The limit of the whole platform is set by the owner alone. Without it nothing runs in that month.
    if not exists (select from werkstatt_ai_private.budget where scope = '' and period = day and enabled) then missing := missing || day::text; end if;
  end loop;
  return jsonb_build_object('state', werkstatt_ai_private.package_state(p_company), 'platform_budget_missing', missing);
end $$;
revoke all on function public.maxi_owner(uuid, text, text, text, integer, boolean, bigint) from public, anon, authenticated;
grant execute on function public.maxi_owner(uuid, text, text, text, integer, boolean, bigint) to service_role;
commit;
