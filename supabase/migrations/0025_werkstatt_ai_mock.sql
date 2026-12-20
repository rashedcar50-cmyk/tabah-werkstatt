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
  -- Manual recovery only (docs/werkstatt-ai-p1.md). An evidence reference, never free text or personal data.
  recovered_at timestamptz,
  recovery_ref text check (recovery_ref ~ '^[A-Za-z0-9._:-]{8,80}$'),
  primary key (company_id,actor,request_id),
  foreign key (period,company_id) references werkstatt_ai_private.budget(period,scope),
  check ((state='settled') = (actual is not null)),
  check ((recovered_at is null) = (recovery_ref is null)),
  check (recovered_at is null or (state='uncertain' and actual is null))
);
create index on werkstatt_ai_private.request(period,company_id);
create index on werkstatt_ai_private.request(actor,created_at);
create index on werkstatt_ai_private.request(company_id) where state='reserved';
alter table werkstatt_ai_private.entitlement enable row level security;
alter table werkstatt_ai_private.budget enable row level security;
alter table werkstatt_ai_private.request enable row level security;
revoke all on all tables in schema werkstatt_ai_private from public, anon, authenticated, service_role;

-- Orphan recovery (P1-3-FIX). Operator-run, one named row, never automatic. A reservation whose worker is
-- proven gone becomes 'uncertain': the full lease stays charged in its own period against the platform and
-- the workshop, the row keeps blocking replay of the request id, and a still-running worker can no longer
-- dispatch or settle it. It only frees the user's and workshop's concurrent-reservation slots. The age is a
-- minimum guard, not proof; the evidence reference must point to that proof (docs/werkstatt-ai-p1.md).
create function werkstatt_ai_private.quarantine_reserved(p_company text, p_actor uuid, p_request uuid, p_ref text)
returns text language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if p_ref is null or p_ref !~ '^[A-Za-z0-9._:-]{8,80}$' then
    raise exception 'evidence reference required' using errcode = '22023';
  end if;
  update werkstatt_ai_private.request
    set state = 'uncertain', finished_at = clock_timestamp(), recovered_at = clock_timestamp(), recovery_ref = p_ref
    where company_id = p_company and actor = p_actor and request_id = p_request and state = 'reserved'
      and actual is null and created_at < clock_timestamp() - interval '15 minutes';
  if not found then
    raise exception 'no eligible reserved row' using errcode = 'P0002';
  end if;
  return 'uncertain';
end $$;
revoke all on function werkstatt_ai_private.quarantine_reserved(text, uuid, uuid, text)
  from public, anon, authenticated, service_role;
commit;
