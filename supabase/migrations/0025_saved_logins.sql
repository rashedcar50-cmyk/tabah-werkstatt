-- The owner keeps a copy of each workshop's access (owner 21.12.2026):
-- "the login data stay saved with me. If the customer changes them and then loses them or has any problem,
--  I press a button in his data, it sends the same e-mail, his own login data are replaced and he gets back
--  into the same workshop with the saved data."
--
-- One row per workshop: the user name, the password the owner gave (encrypted with AES-GCM by the server
-- function workshop-admin; the key is derived from the pepper in private.pin_secret, never stored here) and the
-- e-mail the access was sent to. Only the platform owner sees it, through workshop-admin (action "saved").
-- Nothing here is readable by the app (RLS on, no policies, no grants to anon/authenticated).
begin;

create table if not exists public.workshop_saved_logins (
  company_id text primary key check (length(company_id) between 1 and 80),
  username text not null check (length(username) between 1 and 60),
  secret text not null,
  email text,
  updated_at timestamptz not null default now()
);
alter table public.workshop_saved_logins enable row level security;
revoke all on public.workshop_saved_logins from public, anon, authenticated;
grant all on public.workshop_saved_logins to service_role;

commit;
