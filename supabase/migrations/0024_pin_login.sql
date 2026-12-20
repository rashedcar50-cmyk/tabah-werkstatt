-- Login with a user name and a short password (owner 20.12.2026):
-- "user name without rules (letters, digits or anything, even a single dot); password at least 4 characters,
--  nothing required" -- for the workshop program.
--
-- How it stays safe with a 4-digit password:
--  * the password is never checked by the auth server directly. The server function pin-auth checks it against
--    pin_hashes (HMAC-SHA256 with a secret pepper that lives only in this database) and locks a name for 15 minutes
--    after 5 wrong tries (login_attempts);
--  * only after a correct check does pin-auth hand out the real auth password: a long value derived from the
--    pepper, the user id and the short password. Trying short passwords against the auth server is useless.
--  * nothing here is readable by the app (RLS on, no policies, no grants to anon/authenticated); only the
--    server functions with the service role use these tables and functions.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.pin_secret (
  id int primary key default 1 check (id = 1),
  pepper text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
insert into private.pin_secret (id) values (1) on conflict (id) do nothing;
revoke all on private.pin_secret from public, anon, authenticated;

-- One user name per login; compared in its normalised form (trimmed, NFC, lower case).
create table if not exists public.login_names (
  name_norm text primary key check (length(name_norm) between 1 and 60),
  name text not null,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.pin_hashes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hash text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.login_attempts (
  key text primary key,
  fails int not null default 0,
  first_at timestamptz not null default now(),
  locked_until timestamptz
);
alter table public.login_names enable row level security;
alter table public.pin_hashes enable row level security;
alter table public.login_attempts enable row level security;
revoke all on public.login_names, public.pin_hashes, public.login_attempts from public, anon, authenticated;

-- The pepper and the id behind an e-mail, for the server functions only.
create or replace function public.pin_pepper() returns text
  language sql stable security definer set search_path = '' as
$$ select pepper from private.pin_secret where id = 1 $$;
create or replace function public.auth_uid_by_email(e text) returns uuid
  language sql stable security definer set search_path = '' as
$$ select id from auth.users where lower(email) = lower(trim(e)) limit 1 $$;
revoke all on function public.pin_pepper() from public, anon, authenticated;
revoke all on function public.auth_uid_by_email(text) from public, anon, authenticated;
grant execute on function public.pin_pepper() to service_role;
grant execute on function public.auth_uid_by_email(text) to service_role;
grant all on public.login_names, public.pin_hashes, public.login_attempts to service_role;

commit;
