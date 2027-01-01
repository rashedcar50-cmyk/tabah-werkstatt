#!/usr/bin/env bash
# Workshop orders (0057, 0058) in a throwaway PostgreSQL: the whole migration chain, then invented workshops, orders and
# payments. Never touches a real project. Run as an unprivileged user with the PostgreSQL binaries on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d /tmp/ws-pg.XXXXXXXX)
initdb -U supabase_admin --auth=trust -D "$work" --no-locale -E UTF8 >/dev/null
pg_ctl -D "$work" -l "$work/log" -o "-c listen_addresses='' -k $work" -w start >/dev/null
trap 'pg_ctl -D "$work" -m fast stop >/dev/null; rm -rf -- "$work"' EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -h "$work" -d postgres "$@"; }
q -U supabase_admin <<'SQL'
create role postgres login createrole nosuperuser nobypassrls;
grant create on database postgres to postgres; alter schema public owner to postgres;
create role anon; create role authenticated; create role service_role;
create schema extensions; create extension pgcrypto with schema extensions;
create schema storage; create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key,bucket_id text,name text);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
create schema auth; create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated,postgres; grant select,references on auth.users to postgres; grant usage on schema storage to postgres;
alter table storage.objects owner to postgres; alter table storage.buckets owner to postgres; alter schema extensions owner to postgres;
grant execute on function extensions.hmac(bytea,bytea,text) to postgres with grant option;
grant usage on schema extensions to authenticated;
create role app login; grant anon, authenticated to app;
-- As in a Supabase project: new objects are open to the app roles until a migration closes them.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
SQL
orders="supabase/migrations/0057_workshop_orders.sql supabase/migrations/0058_workshop_orders_net.sql"
# 0026-0034 and 0036+ of Werkstatt AI check their own signer set-up (tests/wai); nothing of it is used here.
for f in supabase/migrations/00{01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25}_*.sql $orders; do
  q -U postgres -f "$f" >/dev/null 2>"$work/err" || { echo "FAIL $f"; cat "$work/err"; exit 1; }
done
q -U supabase_admin -f tests/ws-orders-db.sql
# Two orders at the same moment that only fit one at a time: exactly one goes through.
for i in 1 2; do q -U app -At -c "select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',false)" \
  -c 'set role authenticated' -c "begin" -c "select 'R '||(public.tt_order_place(b, s)->>'ok') from test.ticket where n=$i" -c "select pg_sleep(0.5)" -c "commit" > "$work/out$i" & done; wait
test "$(cat "$work"/out1 "$work"/out2 | grep -c '^R true$')" = 1 && test "$(cat "$work"/out1 "$work"/out2 | grep -c '^R false$')" = 1 || { echo 'FAIL parallel orders'; cat "$work"/out?; exit 1; }
# The way back refuses while orders exist, and removes everything when there are none.
if q -U postgres -f supabase/rollback/0057_workshop_orders_rollback.sql >/dev/null 2>&1; then echo 'FAIL rollback removed orders'; exit 1; fi
q -U postgres -c 'truncate public.tt_line_sources, public.tt_order_lines, public.tt_orders, public.tt_payments' \
  -f supabase/rollback/0057_workshop_orders_rollback.sql >/dev/null
test "$(q -U supabase_admin -At -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relname like 'tt\_%'")" = 0
test "$(q -U supabase_admin -At -c "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'tt\_%'")" = 0
echo 'workshop orders: all database checks passed'
