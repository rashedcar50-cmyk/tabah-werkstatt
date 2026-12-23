-- Owner 24.12.2026: whatever is done in the program belongs to the account, not to the device. Estimates, the
-- journal and the remembered articles were kept on the device only. They get one table: one row per document, the
-- document itself as JSON. A removed document stays as a marked row, so that every device learns of the removal.
begin;
create table public.workshop_docs (
  company_id text not null check (company_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  kind       text not null check (kind in ('estimates', 'journal', 'articles')),
  id         text not null check (length(id) between 1 and 200),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 300000),
  deleted    boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  primary key (company_id, kind, id)
);
create index workshop_docs_changed on public.workshop_docs (company_id, kind, updated_at);
alter table public.workshop_docs enable row level security;
revoke all on public.workshop_docs from public, anon, authenticated;
grant select, insert, update on public.workshop_docs to authenticated;

-- Who writes invoices writes estimates and remembers articles. The journal belongs to the books, and whoever issues an
-- invoice adds its line. A locked workshop has no role (wp_member_role), so nothing passes.
create function public.workshop_doc_can(p_company text, p_kind text) returns boolean
language sql stable security invoker set search_path = pg_catalog as $$
  select case p_kind
    when 'estimates' then public.wp_staff_can(p_company, 'billing')
    when 'articles' then public.wp_staff_can(p_company, 'billing')
    when 'journal' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    else false end
$$;
revoke all on function public.workshop_doc_can(text, text) from public, anon;
grant execute on function public.workshop_doc_can(text, text) to authenticated;
create policy workshop_docs_read on public.workshop_docs for select to authenticated
  using (public.workshop_doc_can(company_id, kind));
create policy workshop_docs_add on public.workshop_docs for insert to authenticated
  with check (public.workshop_doc_can(company_id, kind));
create policy workshop_docs_change on public.workshop_docs for update to authenticated
  using (public.workshop_doc_can(company_id, kind)) with check (public.workshop_doc_can(company_id, kind));

-- Time and writer always come from the server: devices compare with this clock, never with their own.
create function public.workshop_docs_stamp() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
revoke all on function public.workshop_docs_stamp() from public, anon, authenticated;
create trigger workshop_docs_stamp before insert or update on public.workshop_docs
  for each row execute function public.workshop_docs_stamp();
commit;
