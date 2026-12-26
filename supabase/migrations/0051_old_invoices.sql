-- Invoices of an earlier program (owner 26.12.2026): a read-only archive with their own numbers. They are documents of
-- the workshop like the journal: no invoice numbers of this program, no receivables, no bookkeeping. Read by whoever
-- sees invoices or the books.
begin;
alter table public.workshop_docs drop constraint workshop_docs_kind_check;
alter table public.workshop_docs add constraint workshop_docs_kind_check
  check (kind in ('estimates', 'journal', 'articles', 'prefs', 'clash', 'oldinv'));
create or replace function public.workshop_doc_can(p_company text, p_kind text) returns boolean
language sql stable security invoker set search_path = pg_catalog as $$
  select case p_kind
    when 'estimates' then public.wp_staff_can(p_company, 'billing')
    when 'articles' then public.wp_staff_can(p_company, 'billing')
    when 'journal' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    when 'clash' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    when 'oldinv' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    else false end
$$;
commit;
