-- Runs the two routines of 0037: every minute conversations that nobody ended, every night old entries.
-- pg_cron and pg_net are part of Supabase and cost nothing. A database without them keeps the routines for the operator.
begin;
do $schedule$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') or not exists (select from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron or pg_net is missing, nothing scheduled';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  execute $q$ select cron.schedule('maxi-reap', '* * * * *', 'select werkstatt_ai_private.reap()') $q$;
  execute $q$ select cron.schedule('maxi-tidy', '23 2 * * *', 'select werkstatt_ai_private.tidy()') $q$;
end $schedule$;
commit;
