-- Review A2 of 24.12.2026 (B01): two devices changed the same estimate and the later one replaced the whole document.
-- Every document gets a version that only the server counts. A device says which version its change is based on; if
-- the document has moved on, the change is refused and the device merges first. The rights stay those of 0039/0040.
begin;
alter table public.workshop_docs add column rev bigint not null default 1;
create or replace function public.workshop_docs_stamp() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  new.rev := case when tg_op = 'UPDATE' then old.rev + 1 else 1 end;
  return new;
end $$;
revoke all on function public.workshop_docs_stamp() from public, anon, authenticated;

-- p_rows: [{id, data, deleted, rev}], rev 0 for a document the device believes to be new.
-- Returns {done: [{id, rev}], refused: [id]}. Runs with the rights of the caller: row level security decides.
create function public.workshop_docs_put(p_company text, p_kind text, p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog as $$
declare r jsonb; v bigint; done jsonb := '[]'::jsonb; refused jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'rows' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v := null;
    if coalesce((r->>'rev')::bigint, 0) = 0 then
      insert into public.workshop_docs (company_id, kind, id, data, deleted)
        values (p_company, p_kind, r->>'id', coalesce(r->'data', '{}'::jsonb), coalesce((r->>'deleted')::boolean, false))
        on conflict (company_id, kind, id) do nothing returning rev into v;
    else
      update public.workshop_docs set data = coalesce(r->'data', '{}'::jsonb), deleted = coalesce((r->>'deleted')::boolean, false)
        where company_id = p_company and kind = p_kind and id = r->>'id' and rev = (r->>'rev')::bigint returning rev into v;
    end if;
    if v is null then refused := refused || jsonb_build_array(r->>'id');
    else done := done || jsonb_build_array(jsonb_build_object('id', r->>'id', 'rev', v)); end if;
  end loop;
  return jsonb_build_object('done', done, 'refused', refused);
end $$;
revoke all on function public.workshop_docs_put(text, text, jsonb) from public, anon;
grant execute on function public.workshop_docs_put(text, text, jsonb) to authenticated;
commit;
