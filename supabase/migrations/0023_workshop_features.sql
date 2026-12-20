-- Tabah Werkstatt | Sections per workshop (owner 20.12.2026): the platform owner chooses which program sections
-- a workshop sees (customers, vehicles, invoices ...). Start page, help, settings and Teiltool are always there
-- (decided in the app, js/workshop-features.js).
-- No row = every section: all existing workshops stay as they are.
-- Written only by the server function workshop-admin (service role, platform owner only); the members of a
-- workshop read their own row. Requires 0001 (company_memberships).
begin;

create table if not exists public.workshop_features (
  company_id text primary key check (company_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  features   text[] not null default '{}' check (cardinality(features) <= 40),
  updated_at timestamptz not null default now()
);

alter table public.workshop_features enable row level security;
revoke all on public.workshop_features from public, anon, authenticated;
grant select on public.workshop_features to authenticated;
grant all on public.workshop_features to service_role;

drop policy if exists wf_member_read on public.workshop_features;
create policy wf_member_read on public.workshop_features for select to authenticated
  using (exists (select 1 from public.company_memberships m
                  where m.company_id = workshop_features.company_id and m.user_id = auth.uid() and m.active));

commit;
