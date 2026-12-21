#!/usr/bin/env bash
# Synthetic per-run TLS material for the stage A: tls-material.sh <dir>
# Public CA certificate 0644 (readable by every service UID); CA and server private keys 0600 owner.
# Modes are set explicitly, so a restrictive umask (e.g. 077) cannot make the public CA unreadable.
set -euo pipefail
(( EUID != 0 )) || exit 1
umask 077
t=${1:?dir}
mkdir -m 700 -- "$t"
[[ -d $t && ! -L $t ]] || { echo "TLS: $t missing"; exit 1; }
q() { openssl "$@" 2>/dev/null; }
q req -x509 -new -newkey rsa:2048 -nodes -days 1 -subj '/CN=WAI harness CA' -addext basicConstraints=critical,CA:TRUE \
  -keyout "$t/ca.key" -out "$t/ca.crt"
q req -new -newkey rsa:2048 -nodes -subj '/CN=localhost' -keyout "$t/server.key" -out "$t/server.csr"
printf 'subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' >"$t/ext"
q x509 -req -in "$t/server.csr" -CA "$t/ca.crt" -CAkey "$t/ca.key" -CAcreateserial -days 1 -extfile "$t/ext" -out "$t/server.crt"
chmod 0644 "$t/ca.crt" "$t/server.crt"
chmod 0600 "$t/ca.key" "$t/server.key"
rm -f "$t/server.csr" "$t/ext" "$t/ca.srl"
[[ $(stat -c %a "$t/ca.crt") == 644 && $(stat -c %a "$t/ca.key") == 600 && $(stat -c %a "$t/server.key") == 600 ]] || { echo "TLS: modes"; exit 1; }
openssl verify -CAfile "$t/ca.crt" "$t/server.crt" >/dev/null
