-- Web search for the diagnosis (owner 23.12.2026). A search costs more than a plain answer, so it has its own
-- reservation: 150000 micro-USD, the ceiling of one answer with up to three searches. The real use is charged.
-- Only the price check inside wai_mock_v1 changes. The body is taken from the database and must be exactly the one
-- of 0030, otherwise nothing is changed.
begin;
grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
do $patch$
declare
  target regprocedure := 'public.wai_mock_v1(text,text)'::regprocedure;
  body text := (select prosrc from pg_proc where oid = target);
  old constant text := $old$    if amount is null or amount is distinct from (l->>'amount')::integer
       or l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;$old$;
  new constant text := $new$    if l->>'tariff'='web-2026-12-23-v1' and l->>'model'='gpt-6.1-terra' then amount := 150000;
    elsif l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;
    if amount is null or amount is distinct from (l->>'amount')::integer then return bad; end if;$new$;
begin
  if md5(body) <> '10cda163dc39d8469641156568f6850b' or length(body) - length(replace(body, old, '')) <> length(old) then
    raise exception 'wai_mock_v1 is not the version of 0030';
  end if;
  execute 'create or replace function public.wai_mock_v1(p_body text,p_mac text) returns jsonb '
    || 'language plpgsql volatile security definer set search_path=pg_catalog set lock_timeout=''2s'' as '
    || quote_literal(replace(body, old, new));
end $patch$;
reset role;
revoke create on schema public from wai_rpc_owner;
revoke wai_rpc_owner from current_user;
-- Same owner, same rights, new body. Anything else rolls back.
do $check$
declare
  p pg_proc%rowtype;
begin
  select * into p from pg_proc where oid = 'public.wai_mock_v1(text,text)'::regprocedure;
  if md5(p.prosrc) <> 'c00edac5ab62d4f8a8a37bf0ec83eebf' or not p.prosecdef or p.proowner <> 'wai_rpc_owner'::regrole
    or p.proconfig is distinct from array['search_path=pg_catalog','lock_timeout=2s']
    or not has_function_privilege('authenticated', p.oid, 'execute')
    or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')
    or has_schema_privilege('wai_rpc_owner', 'public', 'create')
    or exists(select from pg_auth_members where roleid = 'wai_rpc_owner'::regrole and (set_option or inherit_option))
  then raise exception 'Unexpected WAI function after 0032'; end if;
end $check$;
commit;
