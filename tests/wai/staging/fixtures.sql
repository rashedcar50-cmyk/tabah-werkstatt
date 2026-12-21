-- Synthetic fixtures for the P1-8 harness (psql -v ua ub ur ud: synthetic user ids). No real data.
-- Applied only to the disposable harness database. Objects named wai_harness_* exist only there.
-- The runtime password is read from the run-owned scratch file, never passed on the command line.
\set ON_ERROR_STOP on
\set edgepw `cat "$WAI_SCRATCH/secrets/edgepw"`
begin;
insert into public.companies(id, name) values ('wai-a', 'Synthetic Werkstatt A'), ('wai-b', 'Synthetic Werkstatt B');
insert into public.company_memberships(company_id, user_id, role) values
  ('wai-a', :'ua', 'manager'), ('wai-b', :'ub', 'manager'), ('wai-a', :'ur', 'mechanic'),
  ('wai-a', :'ud', 'manager'), ('wai-b', :'ud', 'manager');
insert into werkstatt_ai_private.entitlement(company_id, plan, active, expires_at, changed_by, reason)
  select c, 'pilot_mock', true, now() + interval '2 hours', :'ua', 'pilot' from unnest(array['wai-a', 'wai-b']) c;
insert into werkstatt_ai_private.budget(scope, period, cap, turn_cap, enabled)
  select s, date_trunc('month', now() at time zone 'Europe/Berlin')::date, 100000000,
         case when s = '' then 10000 else 100 end, true
  from unnest(array['', 'wai-a', 'wai-b']) s;
-- Restricted runtime identity for the production entrypoint: same grant set as tests/wai/db.mjs (test-only).
create role wai_edge login password :'edgepw' noinherit nosuperuser nobypassrls;
grant authenticated to wai_edge;
grant usage on schema werkstatt_ai_private to wai_edge;
grant select on werkstatt_ai_private.entitlement, werkstatt_ai_private.budget, werkstatt_ai_private.request,
  werkstatt_ai_private.throttle to wai_edge;
grant update(active) on werkstatt_ai_private.entitlement to wai_edge;
grant update(enabled) on werkstatt_ai_private.budget to wai_edge;
grant insert(actor, hits), update(started, hits) on werkstatt_ai_private.throttle to wai_edge;
grant insert(company_id, actor, request_id, fingerprint, period, model, tariff, reserved),
      update(state, finished_at, actual) on werkstatt_ai_private.request to wai_edge;
create policy budget_lock on werkstatt_ai_private.budget for all to wai_edge using (true) with check (false);
create policy grant_lock on werkstatt_ai_private.entitlement for all to wai_edge using (true) with check (false);
create policy ledger_read on werkstatt_ai_private.request for select to wai_edge using (true);
create policy ledger_reserve on werkstatt_ai_private.request for insert to wai_edge with check (state = 'reserved');
create policy ledger_settle on werkstatt_ai_private.request for update to wai_edge using (state = 'reserved')
  with check (state in ('settled', 'uncertain'));
create policy rate_access on werkstatt_ai_private.throttle for all to wai_edge using (true) with check (true);
-- Worker-kill test only: settlement of a listed request waits on an advisory lock that the suite holds, so the
-- reservation is committed and the worker is provably blocked inside settle() when it is killed.
create table werkstatt_ai_private.wai_harness_hold (request_id uuid primary key);
grant select on werkstatt_ai_private.wai_harness_hold to wai_edge;
create function werkstatt_ai_private.wai_harness_hold() returns trigger language plpgsql as $$
begin
  if exists (select 1 from werkstatt_ai_private.wai_harness_hold h where h.request_id = new.request_id) then
    perform pg_advisory_xact_lock(424242);
  end if;
  return new;
end $$;
create trigger wai_harness_hold before update on werkstatt_ai_private.request
  for each row execute function werkstatt_ai_private.wai_harness_hold();
commit;
