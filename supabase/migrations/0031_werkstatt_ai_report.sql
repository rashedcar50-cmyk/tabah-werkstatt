-- Reports about AI answers from inside the app (Google Play: AI-generated content). Additive to 0026-0030.
-- A report holds only what the user sends on purpose: one question, one answer, one reason.
-- Read by the platform owner in the database. No application role can read, change or delete it.
begin;
create table werkstatt_ai_private.report(
  id bigint generated always as identity primary key,
  created_at timestamptz not null default clock_timestamp(),
  company_id text not null check(company_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  actor uuid not null,
  reason text not null check(reason in ('offensive','wrong','other')),
  question text not null check(char_length(question)<=1000),
  answer text not null check(char_length(answer) between 1 and 6000),
  handled_at timestamptz
);
create index on werkstatt_ai_private.report(actor,created_at);
alter table werkstatt_ai_private.report enable row level security;
revoke all on werkstatt_ai_private.report from public,anon,authenticated,service_role;

create function public.wai_report_v1(p_company text,p_reason text,p_question text,p_answer text) returns text
language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout='2s' as $$
declare
  u uuid := auth.uid();
begin
  if u is null or p_company is null or public.wp_member_role(p_company) is null then return 'denied'; end if;
  if p_reason is null or p_reason not in ('offensive','wrong','other')
     or p_question is null or char_length(p_question)>1000
     or p_answer is null or char_length(p_answer) not between 1 and 6000 then return 'invalid'; end if;
  -- Counts under a lock, so parallel calls cannot pass the daily limit.
  perform pg_advisory_xact_lock(hashtextextended(u::text,31));
  delete from werkstatt_ai_private.report where created_at<clock_timestamp()-interval '180 days';
  if (select count(*) from werkstatt_ai_private.report where actor=u
      and created_at>clock_timestamp()-interval '1 day')>=20 then return 'limit'; end if;
  insert into werkstatt_ai_private.report(company_id,actor,reason,question,answer)
    values(p_company,u,p_reason,p_question,p_answer);
  return 'ok';
end $$;
revoke all on function public.wai_report_v1(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.wai_report_v1(text,text,text,text) to authenticated;

-- 0026 allowed at most 100 turns per workshop and month. The owner's trial needs more, the money cap stays the limit.
alter table werkstatt_ai_private.budget drop constraint budget_check;
alter table werkstatt_ai_private.budget add constraint budget_turn_cap_check
  check(turn_cap>0 and (scope='' or turn_cap<=2000));
commit;
