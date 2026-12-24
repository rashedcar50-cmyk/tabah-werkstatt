-- Owner decision of 24.12.2026 after the legal review: the owner of a workshop no longer reads the conversations of
-- the staff. Everybody reads and removes the own entries only. The owner sees how often each person used Maxi in the
-- last 30 days, nothing of the content.
begin;
drop policy maxi_log_read on public.maxi_log;
drop policy maxi_log_remove on public.maxi_log;
create policy maxi_log_read on public.maxi_log for select to authenticated
  using (user_id = auth.uid() and public.wp_member_role(company_id) is not null);
create policy maxi_log_remove on public.maxi_log for delete to authenticated
  using (user_id = auth.uid() and public.wp_member_role(company_id) is not null);
create function public.maxi_log_counts(p_company text)
returns table (user_id uuid, user_name text, entries bigint, last_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select l.user_id, max(l.user_name), count(*), max(l.at) from public.maxi_log l
   where l.company_id = p_company and l.at > now() - interval '30 days' and public.wp_staff_can(p_company, 'admin')
   group by l.user_id order by count(*) desc
$$;
revoke all on function public.maxi_log_counts(text) from public, anon;
grant execute on function public.maxi_log_counts(text) to authenticated;
commit;
