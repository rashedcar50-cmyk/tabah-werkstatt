#!/usr/bin/env bash
# P1-3-FIX-TLS: disposable PostgreSQL 16 on 127.0.0.1 with synthetic CAs. No real credentials, no hosted resources.
# Run as an unprivileged user with PostgreSQL 16 binaries, openssl and Deno on PATH.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d /tmp/wai-tls.XXXXXXXX)
pki="$work/pki"; data="$work/data"; mkdir -p "$pki"
cleanup() { pg_ctl -D "$data" -m fast stop >/dev/null 2>&1 || true; rm -rf -- "$work"; }
trap cleanup EXIT
q() { openssl "$@" >/dev/null 2>&1; }
ca() { q req -x509 -new -newkey rsa:2048 -nodes -days 2 -subj "/CN=$2" -keyout "$pki/$1.key" -out "$pki/$1.crt"; }
leaf() { # name, CA, SAN
  q req -new -newkey rsa:2048 -nodes -subj "/CN=$1" -keyout "$pki/$1.key" -out "$pki/$1.csr"
  printf 'subjectAltName=%s\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' "$3" >"$pki/$1.ext"
  q x509 -req -in "$pki/$1.csr" -CA "$pki/$2.crt" -CAkey "$pki/$2.key" -CAcreateserial -days 2 -extfile "$pki/$1.ext" -out "$pki/$1.crt"
}
ca ca-good 'WAI synthetic test CA'
ca ca-other 'WAI unrelated test CA'
leaf server ca-good 'DNS:localhost'
leaf server-other-host ca-good 'DNS:db.other.invalid'
q req -x509 -new -newkey rsa:2048 -nodes -days 2 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' \
  -keyout "$pki/self.key" -out "$pki/self.crt"
chmod 600 "$pki"/*.key
port=$((20000 + RANDOM % 20000))
initdb -U postgres --auth=trust -D "$data" --no-locale -E UTF8 >/dev/null
cat >>"$data/postgresql.conf" <<EOF
listen_addresses = '127.0.0.1'
port = $port
unix_socket_directories = '$work'
ssl = on
ssl_cert_file = '$pki/server.crt'
ssl_key_file = '$pki/server.key'
log_connections = on
EOF
# TLS-only over TCP with SCRAM; the socket stays for the local fixture owner.
printf 'local all postgres trust\nhostssl all wai_tls 127.0.0.1/32 scram-sha-256\n' >"$data/pg_hba.conf"
pg_ctl -D "$data" -l "$work/log" start >/dev/null
pass=$(openssl rand -hex 24)
psql -h "$work" -p "$port" -U postgres -qAt -v ON_ERROR_STOP=1 \
  -c "create role wai_tls login password '$pass'" >/dev/null
export WAI_TLS_WORK="$work" WAI_TLS_PORT="$port" WAI_TLS_PASS="$pass"
deno run --config tests/wai/deno.json --node-modules-dir=none --no-lock --allow-read="$work",. --allow-write="$work" --allow-env \
  --allow-run=pg_ctl,psql,deno --allow-net=127.0.0.1,localhost tests/wai/tls.mjs
