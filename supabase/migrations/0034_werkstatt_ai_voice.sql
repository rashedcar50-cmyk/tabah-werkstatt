-- Voice (owner 23.12.2026). A live conversation reserves 600000 micro-USD (ten minutes and its lookups), a dictation
-- 10000 (two minutes). The real length is charged afterwards. Same method as 0032: only the price check changes, and
-- only when the body is exactly the one of 0032.
begin;
grant wai_rpc_owner to current_user with set true, inherit false;
grant create on schema public to wai_rpc_owner;
set local role wai_rpc_owner;
do $patch$
declare
  target regprocedure := 'public.wai_mock_v1(text,text)'::regprocedure;
  body text := (select prosrc from pg_proc where oid = target);
  old constant text := $old$    elsif l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;$old$;
  new constant text := $new$    elsif l->>'tariff'='voice-2026-12-23-v1' and l->>'model'='gpt-live-1.2' then amount := 600000;
    elsif l->>'tariff'='dictation-2026-12-23-v1' and l->>'model'='gpt-transcribe' then amount := 10000;
    elsif l->>'tariff' is distinct from 'mock-2026-12-20-v1' then return bad; end if;$new$;
begin
  if md5(body) <> 'c00edac5ab62d4f8a8a37bf0ec83eebf' or length(body) - length(replace(body, old, '')) <> length(old) then
    raise exception 'wai_mock_v1 is not the version of 0032';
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
  if md5(p.prosrc) <> 'bff5843502abe45e2794858f6a48f147' or not p.prosecdef or p.proowner <> 'wai_rpc_owner'::regrole
    or p.proconfig is distinct from array['search_path=pg_catalog','lock_timeout=2s']
    or not has_function_privilege('authenticated', p.oid, 'execute')
    or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')
    or has_schema_privilege('wai_rpc_owner', 'public', 'create')
    or exists(select from pg_auth_members where roleid = 'wai_rpc_owner'::regrole and (set_option or inherit_option))
  then raise exception 'Unexpected WAI function after 0034'; end if;
end $check$;
commit;
