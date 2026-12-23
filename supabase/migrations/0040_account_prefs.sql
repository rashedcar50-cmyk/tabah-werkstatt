-- Owner 24.12.2026: the settings of a person follow the account too (language, font, Maxi's face and mode, the
-- list of search sites). One document per person and workshop, readable and writable by that person only.
begin;
alter table public.workshop_docs drop constraint workshop_docs_kind_check,
  add constraint workshop_docs_kind_check check (kind in ('estimates', 'journal', 'articles', 'prefs'));
create policy workshop_docs_own_read on public.workshop_docs for select to authenticated
  using (kind = 'prefs' and id = auth.uid()::text and public.wp_member_role(company_id) is not null);
create policy workshop_docs_own_add on public.workshop_docs for insert to authenticated
  with check (kind = 'prefs' and id = auth.uid()::text and public.wp_member_role(company_id) is not null);
create policy workshop_docs_own_change on public.workshop_docs for update to authenticated
  using (kind = 'prefs' and id = auth.uid()::text and public.wp_member_role(company_id) is not null)
  with check (kind = 'prefs' and id = auth.uid()::text and public.wp_member_role(company_id) is not null);
commit;
