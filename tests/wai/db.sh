#!/usr/bin/env bash
# Run as an unprivileged user with PostgreSQL 16 binaries and Deno on PATH.
set -euo pipefail
cd "$(dirname "$0")/../.."
run_cluster() (
work=$(mktemp -d /tmp/wai-pg.XXXXXXXX)
initdb -U supabase_admin --auth=trust -D "$work" --no-locale -E UTF8 >/dev/null
pg_ctl -D "$work" -l "$work/log" -o "-c listen_addresses='' -k $work -c max_connections=140" start
trap 'pg_ctl -D "$work" -m fast stop && rm -rf -- "$work"' EXIT
deno run --config tests/wai/deno.json --node-modules-dir=none --no-lock --allow-read --allow-write="$work" --allow-env --allow-run --allow-net=127.0.0.1,unix:"$work/.s.PGSQL.5432" tests/wai/db.mjs "$work" "$1"
)
run_cluster clean
run_cluster forward
