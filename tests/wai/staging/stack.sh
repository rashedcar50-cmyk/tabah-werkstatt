#!/usr/bin/env bash
# P1-8 staging harness: services on the dedicated daemon from limits.sh. Runs as root (sudo).
#   pull     pull each verified pin by its linux/amd64 digest; image ID must equal the pinned config digest
#   up       synthetic per-run secrets and TLS; Postgres (network none, owns the namespace), GoTrue, Storage,
#            migrations 0001-0025, fixtures, PostgREST, Kong; then the PWA static server and the production Edge
#            entrypoint (pinned Deno) as host processes joined to the same namespace, inside the slice
#   inspect  isolation evidence for every container and host process
#   in-ns    run a command as the runner user inside the namespace and slice (used by run.sh)
set -euo pipefail
shopt -s inherit_errexit

ID=${WAI_ID:?} REPO=${WAI_REPO:?checkout path}
[[ "$ID" =~ ^[0-9]{1,20}$ ]] || { echo "bad WAI_ID"; exit 1; }
RUN=/run/wai-$ID MNT=/run/wai-$ID/mnt SLICE=wai-$ID.slice
OWNER_UID=${SUDO_UID:?} OWNER_GID=${SUDO_GID:?}
export DOCKER_HOST=unix://$RUN/docker.sock DOCKER_CONFIG=$RUN/docker-config
H=$(dirname "$(readlink -f "$0")")
SCR=$MNT/scratch
TOOLS=$MNT/data/tools
NODE_BIN=${WAI_NODE_BIN:?node bin dir}
[[ -x $NODE_BIN/node ]] || { echo "node missing"; exit 1; }
DB=wai-$ID-db
die() { echo "STACK FAILED: $*" >&2; exit 1; }
[[ $(id -u) == 0 && -S $RUN/docker.sock ]] || die "needs root and the dedicated daemon"
mkdir -p "$DOCKER_CONFIG" && echo '{}' >"$DOCKER_CONFIG/config.json" && chmod 600 "$DOCKER_CONFIG/config.json"

ref() { jq -er --arg n "$1" '.[] | select(.name == $n and .pull == true) | "docker.io/\(.repo)@\(.amd64)"' "$RUN/verified.json"; }

pull() {
  install -m 600 "${WAI_VERIFIED:?}" "$RUN/verified.json"
  local names; names=$(jq -er '[.[] | select(.pull == true) | .name] | join(" ")' "$RUN/verified.json")
  for n in $names; do
    local r cfg id
    r=$(ref "$n"); cfg=$(jq -er --arg n "$n" '.[] | select(.name == $n) | .config' "$RUN/verified.json")
    docker pull -q --platform linux/amd64 "$r" >/dev/null
    id=$(docker image inspect --format '{{.Id}}' "$r")
    [[ $id == "$cfg" ]] || die "$n image id $id differs from verified config $cfg"
    echo "pulled $n $r id=$id"
  done
  df -B1 --output=used,avail "$MNT/data" | tail -1 | awk '{print "data filesystem used=" $1 " avail=" $2}'
}

secrets() {
  umask 077
  mkdir -p "$RUN/secrets" "$RUN/tls"
  local s=$RUN/secrets
  openssl rand -hex 32 >"$s/jwt"; openssl rand -hex 24 >"$s/pg"; openssl rand -hex 24 >"$s/edgepw"
  openssl rand -hex 24 >"$s/fp"; openssl rand -hex 16 >"$s/userpw"
  node --input-type=module -e "
    import { roleToken } from '$H/jwt.mjs'; import { readFileSync, writeFileSync } from 'node:fs';
    const j = readFileSync('$s/jwt', 'utf8').trim();
    writeFileSync('$s/anon', roleToken(j, 'anon')); writeFileSync('$s/service', roleToken(j, 'service_role'));"
  local t=$RUN/tls q='openssl'
  $q req -x509 -new -newkey rsa:2048 -nodes -days 1 -subj '/CN=WAI harness CA' -keyout "$t/ca.key" -out "$t/ca.crt" 2>/dev/null
  $q req -new -newkey rsa:2048 -nodes -subj '/CN=localhost' -keyout "$t/server.key" -out "$t/server.csr" 2>/dev/null
  printf 'subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' >"$t/ext"
  $q x509 -req -in "$t/server.csr" -CA "$t/ca.crt" -CAkey "$t/ca.key" -CAcreateserial -days 1 -extfile "$t/ext" -out "$t/server.crt" 2>/dev/null
  # Copies for the unprivileged suite (scratch is run-owned, 0600). Contents never printed.
  install -d -m 700 -o "$OWNER_UID" -g "$OWNER_GID" "$SCR/secrets"
  for f in jwt pg edgepw fp userpw anon service; do install -m 600 -o "$OWNER_UID" -g "$OWNER_GID" "$s/$f" "$SCR/secrets/$f"; done
  install -m 644 -o "$OWNER_UID" -g "$OWNER_GID" "$t/ca.crt" "$SCR/secrets/ca.crt"
  printf 'localhost:5432:postgres:supabase_admin:%s\n' "$(cat "$s/pg")" >"$SCR/secrets/pgpass"
  chown "$OWNER_UID:$OWNER_GID" "$SCR/secrets/pgpass" && chmod 600 "$SCR/secrets/pgpass"
}

pid() { docker inspect -f '{{.State.Pid}}' "$DB"; }
# Run as the runner user in the stack namespace, inside the slice. Environment is explicit.
in_ns() {
  local p; p=$(pid); [[ $p =~ ^[1-9][0-9]*$ ]] || die "namespace owner not running"
  systemd-run --quiet --scope --slice="$SLICE" -- nsenter --net="/proc/$p/ns/net" -- \
    setpriv --reuid="$OWNER_UID" --regid="$OWNER_GID" --init-groups -- \
    env -i PATH="$NODE_BIN:/usr/local/bin:/usr/bin:/bin" HOME="$SCR/home" WAI_SCRATCH="$SCR" WAI_REPO="$REPO" \
      DENO_DIR="$SCR/deno" WAI_TOOLS="$TOOLS" "$@"
}
psql_admin() { # password from a 0600 pgpass file, never argv; TLS with CA and hostname verification
  in_ns env PGPASSFILE="$SCR/secrets/pgpass" PGSSLMODE=verify-full PGSSLROOTCERT="$SCR/secrets/ca.crt" \
    psql -h localhost -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qAt "$@"
}
common=(--label "wai.run=$ID" --security-opt no-new-privileges --pids-limit 512 --log-opt max-size=1m)

wait_http() { # name url tries
  for _ in $(seq 1 "$3"); do
    if in_ns curl -fsS -o /dev/null -m 2 "$2" 2>/dev/null; then echo "healthy $1"; return 0; fi
    sleep 1
  done
  docker logs --tail 30 "wai-$ID-$1" 2>&1 | sed 's/^/  | /' || true
  die "$1 not healthy"
}

up() {
  secrets
  local s=$RUN/secrets pg jwt anon service img uid
  pg=$(cat "$s/pg"); jwt=$(cat "$s/jwt"); anon=$(cat "$s/anon"); service=$(cat "$s/service")
  img=$(ref postgres)
  uid=$(docker run --rm --network none "${common[@]}" --entrypoint id "$img" -u postgres)
  local gid; gid=$(docker run --rm --network none "${common[@]}" --entrypoint id "$img" -g postgres)
  [[ $uid =~ ^[0-9]+$ && $gid =~ ^[0-9]+$ ]] || die "postgres uid/gid"
  printf 'POSTGRES_PASSWORD=%s\nJWT_SECRET=%s\nJWT_EXP=7200\n' "$pg" "$jwt" >"$s/db.env"
  docker create --name "$DB" --network none "${common[@]}" --memory 3g --memory-swap 3g --cpus 1.5 \
    --cap-drop ALL --cap-add CHOWN --cap-add SETUID --cap-add SETGID --cap-add DAC_OVERRIDE --cap-add FOWNER \
    --mount "type=bind,src=$MNT/db/pgdata,dst=/var/lib/postgresql/data" --tmpfs /tmp:size=64m \
    --env-file "$s/db.env" "$img" postgres -D /etc/postgresql -c listen_addresses=127.0.0.1 -c ssl=on \
    -c ssl_cert_file=/etc/wai-tls/server.crt -c ssl_key_file=/etc/wai-tls/server.key >/dev/null
  # Server key and certificate copied into the container (no mount), owned by the image's postgres user, 0600.
  mkdir -p "$RUN/tlsdir/wai-tls" && cp "$RUN/tls/server.crt" "$RUN/tls/server.key" "$RUN/tlsdir/wai-tls/"
  tar -C "$RUN/tlsdir" --owner="$uid" --group="$gid" --numeric-owner --mode=u=rwX,go= -cf - wai-tls | docker cp -a - "$DB:/etc/"
  docker start "$DB" >/dev/null
  for _ in $(seq 1 90); do
    if docker exec "$DB" pg_isready -h 127.0.0.1 -q 2>/dev/null; then break; fi; sleep 1
  done
  docker exec "$DB" pg_isready -h 127.0.0.1 -q || { docker logs --tail 40 "$DB" 2>&1 | sed 's/^/  | /'; die "postgres not ready"; }
  # Image init may restart once; require two consecutive ready probes over TLS as supabase_admin.
  sleep 3
  psql_admin -c 'select 1' >/dev/null
  [[ $(psql_admin -c "select ssl from pg_stat_ssl where pid = pg_backend_pid()") == t ]] || die "admin session not TLS"
  echo "healthy db (TLS verify-full, CA and hostname checked)"
  psql_admin <<SQL
\\set pw \`cat $SCR/secrets/pg\`
alter role authenticator with password :'pw';
alter role supabase_auth_admin with password :'pw';
alter role supabase_storage_admin with password :'pw';
SQL
  local net="container:$DB"
  printf '%s\n' "GOTRUE_API_HOST=127.0.0.1" "PORT=9999" "API_EXTERNAL_URL=http://localhost:54321/auth/v1" \
    "GOTRUE_DB_DRIVER=postgres" "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$pg@localhost:5432/postgres?sslmode=require" \
    "GOTRUE_SITE_URL=http://localhost:54321" "GOTRUE_JWT_SECRET=$jwt" "GOTRUE_JWT_EXP=3600" "GOTRUE_JWT_AUD=authenticated" \
    "GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated" "GOTRUE_JWT_ADMIN_ROLES=service_role" "GOTRUE_DISABLE_SIGNUP=true" \
    "GOTRUE_EXTERNAL_EMAIL_ENABLED=true" "GOTRUE_MAILER_AUTOCONFIRM=true" "GOTRUE_EXTERNAL_PHONE_ENABLED=false" >"$s/gotrue.env"
  docker run -d --name "wai-$ID-gotrue" --network "$net" "${common[@]}" --memory 512m --memory-swap 512m --cpus 0.5 \
    --cap-drop ALL --read-only --tmpfs /tmp:size=16m --env-file "$s/gotrue.env" "$(ref gotrue)" >/dev/null
  printf '%s\n' "ANON_KEY=$anon" "SERVICE_KEY=$service" "AUTH_JWT_SECRET=$jwt" "PGRST_JWT_SECRET=$jwt" \
    "DATABASE_URL=postgres://supabase_storage_admin:$pg@localhost:5432/postgres?sslmode=require" "SERVER_HOST=127.0.0.1" \
    "SERVER_PORT=5000" "STORAGE_BACKEND=file" "FILE_STORAGE_BACKEND_PATH=/var/lib/storage" "FILE_SIZE_LIMIT=10485760" \
    "TENANT_ID=stub" "REGION=local" "GLOBAL_S3_BUCKET=stub" "ENABLE_IMAGE_TRANSFORMATION=false" >"$s/storage.env"
  docker run -d --name "wai-$ID-storage" --network "$net" "${common[@]}" --memory 768m --memory-swap 768m --cpus 0.5 \
    --cap-drop ALL --tmpfs /var/lib/storage:size=64m --tmpfs /tmp:size=64m --env-file "$s/storage.env" "$(ref storage)" >/dev/null
  wait_http gotrue http://127.0.0.1:9999/health 90
  wait_http storage http://127.0.0.1:5000/status 90
  # Full application migration chain on the disposable database, each file with ON_ERROR_STOP.
  local n=0
  for f in "$REPO"/supabase/migrations/0*.sql; do
    psql_admin -f "$f" >/dev/null || die "migration $(basename "$f") failed"
    n=$((n + 1))
  done
  [[ $n == 25 ]] || die "expected 25 migrations, applied $n"
  echo "migrations: $n files 0001-0025 applied"
  printf '%s\n' "PGRST_DB_URI=postgres://authenticator:$pg@localhost:5432/postgres?sslmode=require" "PGRST_DB_SCHEMAS=public" \
    "PGRST_DB_ANON_ROLE=anon" "PGRST_JWT_SECRET=$jwt" "PGRST_SERVER_HOST=127.0.0.1" "PGRST_SERVER_PORT=3000" >"$s/postgrest.env"
  docker run -d --name "wai-$ID-postgrest" --network "$net" "${common[@]}" --memory 256m --memory-swap 256m --cpus 0.5 \
    --cap-drop ALL --read-only --env-file "$s/postgrest.env" "$(ref postgrest)" >/dev/null
  wait_http postgrest http://127.0.0.1:3000/ 60
  docker create --name "wai-$ID-gateway" --network "$net" "${common[@]}" --memory 512m --memory-swap 512m --cpus 0.5 \
    --cap-drop ALL --tmpfs /tmp:size=64m -e KONG_DATABASE=off -e KONG_DECLARATIVE_CONFIG=/etc/kong/wai.yml \
    -e KONG_PREFIX=/tmp/kong -e KONG_PROXY_LISTEN=127.0.0.1:54321 -e KONG_ADMIN_LISTEN=off -e KONG_NGINX_WORKER_PROCESSES=1 \
    -e KONG_DNS_ORDER=LAST,A -e KONG_ANONYMOUS_REPORTS=off "$(ref gateway)" >/dev/null
  docker cp "$H/kong.yml" "wai-$ID-gateway:/etc/kong/wai.yml"
  docker start "wai-$ID-gateway" >/dev/null
  for _ in $(seq 1 60); do
    code=$(in_ns curl -s -o /dev/null -m 2 -w '%{http_code}' http://127.0.0.1:54321/auth/v1/health || true)
    [[ $code == 200 ]] && break; sleep 1
  done
  [[ $code == 200 ]] || die "gateway not routing"
  echo "healthy gateway (auth route 200)"
}

host_services() {
  local p; p=$(pid)
  printf '%s\n' "WAI_MODE=mock" "SUPABASE_URL=http://localhost:54321" "SUPABASE_ANON_KEY=$(cat "$RUN/secrets/anon")" \
    "WAI_MOCK_DB_URL=postgres://wai_edge:$(cat "$RUN/secrets/edgepw")@localhost:5432/postgres" \
    "WAI_MOCK_DB_CA='$(awk 'BEGIN{ORS="\\n"}1' "$RUN/tls/ca.crt")'" "WAI_FINGERPRINT_KEY=$(cat "$RUN/secrets/fp")" \
    "WAI_MOCK_MODEL=gpt-6-luna" "WAI_ORIGIN=http://localhost:54321" "DENO_DIR=$SCR/deno" "HOME=$SCR/home" >"$RUN/secrets/edge.env"
  for svc in edge static; do
    local cmd
    if [[ $svc == edge ]]; then
      cmd=("$TOOLS/node_modules/.bin/deno" run --cached-only --node-modules-dir=none --no-lock --allow-env --allow-read="$REPO" --allow-net
        "$REPO/supabase/functions/werkstatt-ai/index.ts")
    else
      cmd=("$NODE_BIN/node" "$H/static.mjs" "$REPO" http://localhost:54321 "$SCR/secrets/anon")
    fi
    local envp=(); [[ $svc == edge ]] && envp=(--property=EnvironmentFile="$RUN/secrets/edge.env")
    systemd-run --quiet --unit="wai-$ID-$svc" --slice="$SLICE" --collect "${envp[@]}" \
      --property=StandardOutput="file:$RUN/$svc.log" --property=StandardError="file:$RUN/$svc.log" --property=MemoryMax=512M \
      -- nsenter --net="/proc/$p/ns/net" -- setpriv --reuid="$OWNER_UID" --regid="$OWNER_GID" --init-groups -- "${cmd[@]}"
  done
  for _ in $(seq 1 30); do
    a=$(in_ns curl -s -o /dev/null -m 2 -w '%{http_code}' -X OPTIONS -H 'origin: http://localhost:54321' http://127.0.0.1:8000/ || true)
    b=$(in_ns curl -s -o /dev/null -m 2 -w '%{http_code}' http://127.0.0.1:54321/index.html || true)
    [[ $a == 204 && $b == 200 ]] && break; sleep 1
  done
  [[ $a == 204 && $b == 200 ]] || { tail -20 "$RUN/edge.log" "$RUN/static.log" | sed 's/^/  | /'; die "edge ($a) or app ($b) not up"; }
  echo "healthy edge entrypoint (production index.ts, pinned Deno, cached-only) and PWA via gateway"
}

inspect() {
  local dbid; dbid=$(docker inspect -f '{{.Id}}' "$DB")
  for c in $(docker ps -q --filter "label=wai.run=$ID"); do
    local name mode ports priv sock mounts
    name=$(docker inspect -f '{{.Name}}' "$c"); mode=$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$c")
    ports=$(docker inspect -f '{{json .HostConfig.PortBindings}} {{json .NetworkSettings.Ports}}' "$c")
    priv=$(docker inspect -f '{{.HostConfig.Privileged}} {{.HostConfig.PublishAllPorts}}' "$c")
    mounts=$(docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Source}}->{{.Destination}} {{end}}' "$c")
    sock=$(docker inspect -f '{{range .Mounts}}{{.Source}} {{end}}' "$c" | grep -c 'docker.sock' || true)
    if [[ $c == "${dbid:0:12}"* ]]; then
      [[ $mode == none ]] || die "$name network $mode"
      [[ $mounts == "bind:$MNT/db/pgdata->/var/lib/postgresql/data " ]] || die "$name mounts: $mounts"
    else
      [[ $mode == "container:$dbid" ]] || die "$name network $mode"
      [[ -z $mounts ]] || die "$name mounts: $mounts"
    fi
    [[ $ports =~ ^(\{\}|null)\ (\{\}|null)$ ]] || die "$name ports $ports"
    [[ $priv == 'false false' && $sock == 0 ]] || die "$name privileged/socket"
    echo "isolated $name network=${mode%%:*} ports=none privileged=false socket=none mounts=${mounts:-none}"
  done
  for u in edge static; do
    local mp; mp=$(systemctl show -p MainPID --value "wai-$ID-$u")
    [[ $(readlink "/proc/$mp/ns/net") == $(readlink "/proc/$(pid)/ns/net") ]] || die "$u not in the stack namespace"
    grep -q "/$SLICE/" "/proc/$mp/cgroup" || die "$u not in slice"
    echo "isolated host process $u: stack namespace, slice $SLICE, uid $(stat -c %u "/proc/$mp")"
  done
}

case ${1:-} in
  pull) pull ;;
  up) up; host_services ;;
  inspect) inspect ;;
  in-ns) shift; in_ns "$@" ;;
  *) die "usage: stack.sh pull|up|inspect|in-ns <cmd...>" ;;
esac
