-- Tabah Werkstatt | Archive intake without the app (owner 20.12.2026).
-- Receipts that reach the workshop by e-mail (supplier invoices, subscriptions, cash-sale invoices) are added to
-- <workshop>/archiv/<section>/ of the private bucket workshop-receipts by the Edge Function archiv-ablage,
-- without a signed-in browser.
--
-- Access is a short-lived ticket, never a stored key:
--   * Only the database owner can issue a ticket (Supabase dashboard or the owner's own Supabase connection).
--     anon, authenticated and service_role can neither read, create nor change tickets directly.
--   * A ticket names one workshop, the sections it may fill, at most 100 files and lives at most 30 minutes.
--   * The Edge Function (service_role) may only use a ticket: one call per file, atomically, and give a name back
--     when the upload itself failed. Every accepted file name stays recorded on the ticket.
--   * Nothing is ever overwritten or deleted: the function uploads with upsert = false.
-- Requires 0001 (companies, company_memberships) and 0020 (archive folder in workshop-receipts).
-- The workshop key is the text id used for storage folders and memberships (e.g. 'de'). Production keeps
-- companies.id as bigint, so there is no foreign key: the ticket function checks that the workshop exists.
begin;

create table if not exists public.archive_intake_tickets (
  id uuid primary key default gen_random_uuid(),
  company_id text not null,
  sections text[] not null,
  max_files int not null default 1,
  files text[] not null default '{}',
  note text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint archive_intake_sections check (cardinality(sections) between 1 and 4
    and sections <@ array['einkauf','ausgaben','henry-rechnungen','henry-gutschriften']::text[]),
  constraint archive_intake_max_files check (max_files between 1 and 100),
  constraint archive_intake_lifetime check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  constraint archive_intake_files check (cardinality(files) <= max_files)
);
alter table public.archive_intake_tickets enable row level security;
revoke all on public.archive_intake_tickets from public, anon, authenticated, service_role;

-- Issue a ticket (database owner only). Minutes are kept between 1 and 30. Unknown workshops are refused.
create or replace function public.archive_intake_ticket(p_company text, p_sections text[], p_max_files int default 1,
  p_minutes int default 10, p_note text default null) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.company_memberships m where m.company_id = p_company and m.active)
     and not exists (select 1 from public.companies c where c.id::text = p_company) then
    raise exception 'unknown workshop %', p_company using errcode = '22023';
  end if;
  insert into public.archive_intake_tickets(company_id, sections, max_files, note, created_at, expires_at)
  values (p_company, p_sections, p_max_files, left(p_note, 200), now(),
          now() + make_interval(mins => least(greatest(coalesce(p_minutes, 10), 1), 30)))
  returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.archive_intake_ticket(text, text[], int, int, text) from public, anon, authenticated, service_role;

-- Use a ticket for one file (Edge Function only). Atomic: an expired ticket, a ticket with no files left, a section
-- outside the ticket or a name already recorded on it returns no row, and nothing changes.
create or replace function public.archive_intake_use(p_ticket uuid, p_section text, p_name text)
returns table(out_company text, out_section text)
language sql volatile security definer set search_path = public as $$
  update public.archive_intake_tickets t
     set files = t.files || p_name
   where t.id = p_ticket and t.expires_at > now() and cardinality(t.files) < t.max_files
     and p_section = any(t.sections) and not (p_name = any(t.files))
  returning t.company_id, p_section
$$;
revoke all on function public.archive_intake_use(uuid, text, text) from public, anon, authenticated;
grant execute on function public.archive_intake_use(uuid, text, text) to service_role;

-- Give a name back when its upload failed (Edge Function only), so the same file can be sent again on this ticket.
create or replace function public.archive_intake_release(p_ticket uuid, p_name text) returns void
language sql volatile security definer set search_path = public as $$
  update public.archive_intake_tickets t set files = array_remove(t.files, p_name)
   where t.id = p_ticket and p_name = any(t.files)
$$;
revoke all on function public.archive_intake_release(uuid, text) from public, anon, authenticated;
grant execute on function public.archive_intake_release(uuid, text) to service_role;

commit;
