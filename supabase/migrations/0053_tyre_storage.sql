-- Tyres of customers in the workshop, with warehouses and shelves (owner 26.12.2026): documents of the workshop, kind
-- tyres. Handled by whoever works with vehicles or with the stock. The bookkeeper has nothing to do with them.
begin;
alter table public.workshop_docs drop constraint workshop_docs_kind_check;
alter table public.workshop_docs add constraint workshop_docs_kind_check
  check (kind in ('estimates', 'journal', 'articles', 'prefs', 'clash', 'oldinv', 'tyres'));
create or replace function public.workshop_doc_can(p_company text, p_kind text) returns boolean
language sql stable security invoker set search_path = pg_catalog as $$
  select case p_kind
    when 'estimates' then public.wp_staff_can(p_company, 'billing')
    when 'articles' then public.wp_staff_can(p_company, 'billing')
    when 'journal' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    when 'clash' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    when 'oldinv' then public.wp_staff_can(p_company, 'books') or public.wp_staff_can(p_company, 'billing')
    when 'tyres' then public.wp_staff_can(p_company, 'workshop') or public.wp_staff_can(p_company, 'stock')
    else false end
$$;
commit;
