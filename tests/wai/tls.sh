#!/usr/bin/env bash
# Fresh loopback HTTPS servers only. No DB credentials or remote connections.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d /tmp/wai-tls.XXXXXXXX)
pki="$work/pki"; mkdir -p "$pki"
cleanup() { rm -rf -- "$work"; }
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
leaf server-b ca-other 'DNS:localhost'
leaf expired ca-good 'DNS:localhost'
: >"$pki/index"
echo 10 >"$pki/serial"
cat >"$pki/ca.cnf" <<EOF
[ca]
default_ca=lab
[lab]
database=$pki/index
serial=$pki/serial
new_certs_dir=$pki
certificate=$pki/ca-good.crt
private_key=$pki/ca-good.key
default_md=sha256
policy=policy
[policy]
commonName=supplied
EOF
q ca -batch -notext -config "$pki/ca.cnf" -in "$pki/expired.csr" -extfile "$pki/expired.ext" \
  -startdate 200101000000Z -enddate 210101000000Z -out "$pki/expired.crt"
leaf server-other-host ca-good 'DNS:db.other.invalid'
q req -x509 -new -newkey rsa:2048 -nodes -days 2 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' \
  -keyout "$pki/self.key" -out "$pki/self.crt"
chmod 600 "$pki"/*.key
deno run --no-lock --allow-read="$pki" --allow-net=127.0.0.1,localhost tests/wai/tls.mjs "$pki"
