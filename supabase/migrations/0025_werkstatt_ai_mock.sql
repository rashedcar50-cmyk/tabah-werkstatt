-- P1 simulation only. No seeds, grants, real purchases or changes to business tables.
begin;
create schema werkstatt_ai_private;
revoke all on schema werkstatt_ai_private from public, anon, authenticated, service_role;

create table werkstatt_ai_private.entitlement (
  company_id text primary key check (company_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  plan text not null check (plan = 'pilot_mock'),
  active boolean not null default false,
  expires_at timestamptz not null,
  changed_by uuid not null,
  changed_at timestamptz not null default now(),
  reason text not null check (reason in ('pilot','suspend','renew'))
);

-- Per authenticated principal, independent of company and budget rows.
-- One fixed-size record, overwritten on the next window. No request content.
create table werkstatt_ai_private.throttle (
  actor uuid primary key,
  started timestamptz not null default clock_timestamp(),
  hits integer not null check (hits between 1 and 40)
);
alter table werkstatt_ai_private.throttle enable row level security;

-- Empty scope is the platform. Positive simulated micro-USD limits are mandatory.
create table werkstatt_ai_private.budget (
  scope text not null check (scope ~ '^[A-Za-z0-9_-]{0,64}$'),
  period date not null check (extract(day from period)=1),
  cap bigint not null check (cap > 0),
  turn_cap integer not null check (turn_cap > 0 and (scope='' or turn_cap<=100)),
  enabled boolean not null default false,
  primary key (period,scope)
);

-- A single ledger entry contributes to both limits. No dual counter to drift.
create table werkstatt_ai_private.request (
  company_id text not null check (company_id <> ''),
  actor uuid not null,
  request_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  period date not null,
  model text not null,
  tariff text not null,
  reserved integer not null check (reserved > 0),
  actual integer check (actual between 0 and reserved),
  state text not null default 'reserved' check (state in ('reserved','uncertain','settled')),
  created_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  primary key (company_id,actor,request_id),
  foreign key (period,company_id) references werkstatt_ai_private.budget(period,scope),
  check ((state='settled') = (actual is not null))
);
create index on werkstatt_ai_private.request(period,company_id);
create index on werkstatt_ai_private.request(actor,created_at);
create index on werkstatt_ai_private.request(company_id) where state='reserved';
alter table werkstatt_ai_private.entitlement enable row level security;
alter table werkstatt_ai_private.budget enable row level security;
alter table werkstatt_ai_private.request enable row level security;
revoke all on all tables in schema werkstatt_ai_private from public, anon, authenticated, service_role;
commit;
