#!/usr/bin/env bash
# P1-8/P1-10 staging harness: services on the dedicated daemon from limits.sh. Runs as root (sudo).
#   pull          pull each verified pin by its linux/amd64 digest; image ID must equal the pinned config digest
#   up            synthetic per-run secrets and TLS; Postgres (network none, owns the namespace), GoTrue, Storage,
#                 migrations 0001-0025, PostgREST, Kong (API origin http://localhost:54321); then two sandboxed host
#                 services in the same network namespace: PWA static server (own user, app origin
#                 http://localhost:8080) and the production Edge entrypoint (own user, pinned Deno, DENO-PROXY)
#   inspect       isolation evidence for every container and host service
#   run-t         run a command as the test identity (suite/browser) in the namespace, sandboxed, synchronous
#   acquire-t/e   tool acquisition as the test/edge identity, host network, sandboxed (acquisition only)
#   restart-edge  start the Edge service again after the worker-kill test
# Host services never get the runner's groups, capabilities, home, Docker/containerd sockets, other identities'
# scratch trees or the run's root-only secrets; each may write only its own scratch tree (systemd sandboxing).
set -euo pipefail
shopt -s inherit_errexit

ID=${WAI_ID:?} REPO=${WAI_REPO:?checkout copy}
[[ "$ID" =~ ^[0-9]{1,20}$ ]] || { echo "bad WAI_ID"; exit 1; }
RUN=/run/wai-$ID MNT=/run/wai-$ID/mnt SLICE=wai$ID.slice
SCR=$MNT/scratch TOOLS=$MNT/data/tools LOGS=$MNT/data/logs SIGNALS=$RUN/signals
export DOCKER_HOST=unix://$RUN/docker.sock DOCKER_CONFIG=$RUN/docker-config
H=$(dirname "$(readlink -f "$0")")
NODE_BIN=${WAI_NODE_BIN:?node bin dir}
[[ -x $NODE_BIN/node ]] || { echo "node missing"; exit 1; }
DB=wai-$ID-db
APP=http://localhost:8080 API=http://localhost:54321
die() { echo "STACK FAILED: $*" >&2; exit 1; }
# Diagnostics never print tokens, long hex secrets, e-mail addresses or URL credentials.
redact() { sed -E 's/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_.-]+/[jwt]/g; s/[0-9a-f]{24,}/[hex]/g; s/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/[email]/g; s#(://[^:/ ]+:)[^@ ]+@#\1[pw]@#g'; }
[[ $(id -u) == 0 && -S $RUN/docker.sock ]] || die "needs root and the dedicated daemon"
mkdir -p "$DOCKER_CONFIG" && echo '{}' >"$DOCKER_CONFIG/config.json" && chmod 600 "$DOCKER_CONFIG/config.json"
uidof() { id -u "wai$ID$1"; }
gidof() { id -g "wai$ID$1"; }

ref() { jq -er --arg n "$1" '.[] | select(.name == $n and .pull == true) | "docker.io/\(.repo)@\(.amd64)"' "$RUN/verified.json"; }

pull() {
  install -m 600 "${WAI_VERIFIED:?}" "$RUN/verified.json"
  local names; names=$(jq -er '[.[] | select(.pull == true) | .name] | join(" ")' "$RUN/verified.json")
  for n in $names; do
    local r cfg id
    r=$(ref "$n"); cfg=$(jq -er --arg n "$n" '.[] | select(.name == $n) | .config' "$RUN/verified.json")
    docker pull -q --platform linux/amd64 "$r" >/dev/null
    id=$(docker image inspect --format '{{.Id}}' "$r")
    [[ $id == "$cfg" ]] || die "$n image id differs from the verified config digest"
    echo "pulled $n $r id=$id"
  done
  df -B1 --output=used,avail "$MNT/data" | tail -1 | awk '{print "data filesystem used=" $1 " avail=" $2}'
}

pid() { docker inspect -f '{{.State.Pid}}' "$DB"; }

# Sandbox for a host identity (t: suite+browser, e: Edge, w: PWA server). Prints systemd-run properties.
sandbox() {
  local r=$1 netns=$2 u="wai$ID$1" others="" o
  for o in t e w; do [[ $o == "$r" ]] || others="$others $SCR/$o"; done
  local props=(-p User="$u" -p Group="$u" -p SupplementaryGroups= -p NoNewPrivileges=yes -p CapabilityBoundingSet=
    -p AmbientCapabilities= -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes -p PrivateDevices=yes
    -p ProtectKernelTunables=yes -p ProtectKernelModules=yes -p ProtectKernelLogs=yes -p ProtectControlGroups=yes
    -p ProtectClock=yes -p RestrictSUIDSGID=yes -p LockPersonality=yes -p UMask=0077
    -p "InaccessiblePaths=-/run/docker.sock -/run/containerd -/var/lib/docker -/var/lib/containerd -/etc/shadow -$RUN/secrets -$RUN/tls -$RUN/docker.sock -$RUN/containerd.sock -$RUN/containerd.toml -$RUN/verified.json -$MNT/db -$MNT/data/docker -$MNT/data/containerd -$MNT/data/containerd-state -$MNT/data/exec -$LOGS$others"
    -p "ReadWritePaths=$SCR/$r" -p Slice="$SLICE" -p MemoryMax=2G -p TasksMax=512
    -p Environment="PATH=$NODE_BIN:/usr/local/bin:/usr/bin:/bin HOME=$SCR/$r/home TMPDIR=$SCR/$r/tmp")
  [[ $netns == ns ]] && props+=(-p NetworkNamespacePath="/proc/$(pid)/ns/net")
  printf '%s\0' "${props[@]}"
}
props() { mapfile -d '' P < <(sandbox "$@"); }

# Synchronous run as the test identity inside the stack namespace (stdin/stdout piped, exit code propagated).
run_t() {
  local P; props t ns
  systemd-run --quiet --wait --pipe --collect --service-type=exec "${P[@]}" \
    -p Environment="WAI_SCRATCH=$SCR/t WAI_OUT=$SCR/t/out WAI_SIGNALS=$SIGNALS WAI_REPO=$REPO WAI_TOOLS=$TOOLS WAI_RUN=$RUN WAI_APP=$APP WAI_API=$API" \
    -- "$@"
}
acquire() { # acquisition only: host network, sandboxed, writable: own scratch (+ tools for t)
  local r=$1 P; shift; props "$r" host
  local extra=(); [[ $r == t ]] && extra=(-p "ReadWritePaths=$TOOLS")
  systemd-run --quiet --wait --pipe --collect --service-type=exec "${P[@]}" "${extra[@]}" \
    -p Environment="npm_config_cache=$SCR/t/npm-cache DENO_DIR=$SCR/e/deno" -- "$@"
}
psql_admin() { # test identity's own 0600 pgpass (never argv); TLS verify-full with CA and hostname
  run_t env PGPASSFILE="$SCR/t/secrets/pgpass" PGSSLMODE=verify-full PGSSLROOTCERT="$SCR/t/secrets/ca.crt" \
    psql -h localhost -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qAt "$@"
}
common=(--label "wai.run=$ID" --security-opt no-new-privileges --pids-limit 512 --log-opt max-size=1m)

wait_http() { # name url tries
  for _ in $(seq 1 "$3"); do
    if run_t curl -fsS -o /dev/null -m 2 "$2" 2>/dev/null; then echo "healthy $1"; return 0; fi
    sleep 1
  done
  docker logs --tail 20 "wai-$ID-$1" 2>&1 | redact | sed 's/^/  | /' || true
  die "$1 not healthy"
}

secrets() {
  umask 077
  mkdir -p "$RUN/secrets" "$RUN/tls"
  local s=$RUN/secrets t u g
  openssl rand -hex 32 >"$s/jwt"; openssl rand -hex 24 >"$s/pg"; openssl rand -hex 24 >"$s/edgepw"
  openssl rand -hex 24 >"$s/fp"; openssl rand -hex 16 >"$s/userpw"
  node --input-type=module -e "
    import { roleToken } from '$H/jwt.mjs'; import { readFileSync, writeFileSync } from 'node:fs';
    const j = readFileSync('$s/jwt', 'utf8').trim();
    writeFileSync('$s/anon', roleToken(j, 'anon')); writeFileSync('$s/service', roleToken(j, 'service_role'));"
  bash "$H/tls-material.sh" "$RUN/tls"
  # Test identity only: what the suite and browser need. Edge and PWA server never see these files.
  u=$(uidof t) g=$(gidof t) t=$SCR/t/secrets
  for f in jwt pg userpw anon service; do install -m 600 -o "$u" -g "$g" "$s/$f" "$t/$f"; done
  install -m 644 -o "$u" -g "$g" "$RUN/tls/ca.crt" "$t/ca.crt"
  printf 'localhost:5432:postgres:supabase_admin:%s\n' "$(cat "$s/pg")" | install -m 600 -o "$u" -g "$g" /dev/stdin "$t/pgpass"
}

# Public CA into a created (not started) container: root:root 0644 via archive, never a mount.
ca_into() {
  mkdir -p "$RUN/cadir" && install -m 644 "$RUN/tls/ca.crt" "$RUN/cadir/wai-ca.crt"
  tar -C "$RUN/cadir" --owner=0 --group=0 --numeric-owner --mode=0644 -cf - wai-ca.crt | docker cp -a - "$1:/etc/"
}
# Verify a file inside a running container is readable as the container process's effective UID/GID (or not).
readable_as_service() { # container path expect(yes|no) [uid gid]
  local p uid gid
  p=$(docker inspect -f '{{.State.Pid}}' "$1")
  uid=${4:-$(awk '/^Uid:/{print $3}' "/proc/$p/status")} gid=${5:-$(awk '/^Gid:/{print $3}' "/proc/$p/status")}
  if setpriv --reuid="$uid" --regid="$gid" --clear-groups -- head -c1 "/proc/$p/root$2" >/dev/null 2>&1; then
    [[ $3 == yes ]] || die "$1:$2 readable by uid $uid"
  else
    [[ $3 == no ]] || die "$1:$2 not readable by its service uid $uid"
  fi
  echo "tls file $1:$2 $([[ $3 == yes ]] && echo readable || echo unreadable) as uid $uid"
}

up() {
  secrets
  local s=$RUN/secrets pg jwt anon service img uid gid
  pg=$(cat "$s/pg"); jwt=$(cat "$s/jwt"); anon=$(cat "$s/anon"); service=$(cat "$s/service")
  img=$(ref postgres)
  uid=$(docker run --rm --network none "${common[@]}" --entrypoint id "$img" -u postgres)
  gid=$(docker run --rm --network none "${common[@]}" --entrypoint id "$img" -g postgres)
  [[ $uid =~ ^[0-9]+$ && $gid =~ ^[0-9]+$ ]] || die "postgres uid/gid"
  printf 'POSTGRES_PASSWORD=%s\nJWT_SECRET=%s\nJWT_EXP=7200\n' "$pg" "$jwt" >"$s/db.env"
  docker create --name "$DB" --network none "${common[@]}" --memory 3g --memory-swap 3g --cpus 1.5 \
    --cap-drop ALL --cap-add CHOWN --cap-add SETUID --cap-add SETGID --cap-add DAC_OVERRIDE --cap-add FOWNER \
    --mount "type=bind,src=$MNT/db/pgdata,dst=/var/lib/postgresql/data" --tmpfs /tmp:size=64m \
    --env-file "$s/db.env" "$img" postgres -D /etc/postgresql -c listen_addresses=127.0.0.1 -c ssl=on \
    -c ssl_cert_file=/etc/wai-tls/server.crt -c ssl_key_file=/etc/wai-tls/server.key >/dev/null
  # Server certificate 0644 and private key 0600, both owned by the image's postgres user; directory 0700.
  mkdir -p "$RUN/tlsdir/wai-tls" && install -m 644 "$RUN/tls/server.crt" "$RUN/tlsdir/wai-tls/" &&
    install -m 600 "$RUN/tls/server.key" "$RUN/tlsdir/wai-tls/" && chmod 700 "$RUN/tlsdir/wai-tls"
  tar -C "$RUN/tlsdir" --owner="$uid" --group="$gid" --numeric-owner -cf - wai-tls | docker cp -a - "$DB:/etc/"
  docker start "$DB" >/dev/null
  for _ in $(seq 1 90); do
    if docker exec "$DB" pg_isready -h 127.0.0.1 -q 2>/dev/null; then break; fi; sleep 1
  done
  docker exec "$DB" pg_isready -h 127.0.0.1 -q || { docker logs --tail 30 "$DB" 2>&1 | redact | sed 's/^/  | /'; die "postgres not ready"; }
  sleep 3
  psql_admin -c 'select 1' >/dev/null
  [[ $(psql_admin -c "select ssl from pg_stat_ssl where pid = pg_backend_pid()") == t ]] || die "admin session not TLS"
  echo "healthy db (admin TLS verify-full, CA and hostname checked)"
  readable_as_service "$DB" /etc/wai-tls/server.key yes "$uid" "$gid"
  readable_as_service "$DB" /etc/wai-tls/server.key no 65534 65534
  psql_admin <<SQL
\\set pw \`cat $SCR/t/secrets/pg\`
alter role authenticator with password :'pw';
alter role supabase_auth_admin with password :'pw';
alter role supabase_storage_admin with password :'pw';
SQL
  local net="container:$DB" verify="sslmode=verify-full&sslrootcert=/etc/wai-ca.crt"
  # GoTrue (pgx) and PostgREST (libpq) verify the CA and hostname. Storage keeps sslmode=require: encrypted, but
  # its certificate is not verified (reported limitation). The CA is copied in before start, so these two
  # containers are not --read-only.
  printf '%s\n' "GOTRUE_API_HOST=127.0.0.1" "PORT=9999" "API_EXTERNAL_URL=$API/auth/v1" \
    "GOTRUE_DB_DRIVER=postgres" "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$pg@localhost:5432/postgres?$verify" \
    "GOTRUE_SITE_URL=$APP" "GOTRUE_URI_ALLOW_LIST=$APP" "GOTRUE_JWT_SECRET=$jwt" "GOTRUE_JWT_EXP=3600" \
    "GOTRUE_JWT_AUD=authenticated" "GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated" "GOTRUE_JWT_ADMIN_ROLES=service_role" \
    "GOTRUE_DISABLE_SIGNUP=true" "GOTRUE_EXTERNAL_EMAIL_ENABLED=true" "GOTRUE_MAILER_AUTOCONFIRM=true" \
    "GOTRUE_EXTERNAL_PHONE_ENABLED=false" >"$s/gotrue.env"
  docker create --name "wai-$ID-gotrue" --network "$net" "${common[@]}" --memory 512m --memory-swap 512m --cpus 0.5 \
    --cap-drop ALL --tmpfs /tmp:size=16m --env-file "$s/gotrue.env" "$(ref gotrue)" >/dev/null
  ca_into "wai-$ID-gotrue"
  docker start "wai-$ID-gotrue" >/dev/null
  printf '%s\n' "ANON_KEY=$anon" "SERVICE_KEY=$service" "AUTH_JWT_SECRET=$jwt" "PGRST_JWT_SECRET=$jwt" \
    "DATABASE_URL=postgres://supabase_storage_admin:$pg@localhost:5432/postgres?sslmode=require" "SERVER_HOST=127.0.0.1" \
    "SERVER_PORT=5000" "STORAGE_BACKEND=file" "FILE_STORAGE_BACKEND_PATH=/var/lib/storage" "FILE_SIZE_LIMIT=10485760" \
    "TENANT_ID=stub" "REGION=local" "GLOBAL_S3_BUCKET=stub" "ENABLE_IMAGE_TRANSFORMATION=false" >"$s/storage.env"
  docker run -d --name "wai-$ID-storage" --network "$net" "${common[@]}" --memory 768m --memory-swap 768m --cpus 0.5 \
    --cap-drop ALL --tmpfs /var/lib/storage:size=64m --tmpfs /tmp:size=64m --env-file "$s/storage.env" "$(ref storage)" >/dev/null
  wait_http gotrue http://127.0.0.1:9999/health 90
  wait_http storage http://127.0.0.1:5000/status 90
  readable_as_service "wai-$ID-gotrue" /etc/wai-ca.crt yes
  local n=0
  for f in "$REPO"/supabase/migrations/0*.sql; do
    psql_admin -f "$f" >/dev/null || die "migration $(basename "$f") failed"
    n=$((n + 1))
  done
  [[ $n == 25 ]] || die "expected 25 migrations, applied $n"
  echo "migrations: $n files 0001-0025 applied"
  printf '%s\n' "PGRST_DB_URI=postgres://authenticator:$pg@localhost:5432/postgres?$verify" "PGRST_DB_SCHEMAS=public" \
    "PGRST_DB_ANON_ROLE=anon" "PGRST_JWT_SECRET=$jwt" "PGRST_SERVER_HOST=127.0.0.1" "PGRST_SERVER_PORT=3000" \
    "PGRST_SERVER_CORS_ALLOWED_ORIGINS=$APP" >"$s/postgrest.env"
  docker create --name "wai-$ID-postgrest" --network "$net" "${common[@]}" --memory 256m --memory-swap 256m --cpus 0.5 \
    --cap-drop ALL --env-file "$s/postgrest.env" "$(ref postgrest)" >/dev/null
  ca_into "wai-$ID-postgrest"
  docker start "wai-$ID-postgrest" >/dev/null
  wait_http postgrest http://127.0.0.1:3000/ 60
  readable_as_service "wai-$ID-postgrest" /etc/wai-ca.crt yes
  docker create --name "wai-$ID-gateway" --network "$net" "${common[@]}" --memory 512m --memory-swap 512m --cpus 0.5 \
    --cap-drop ALL --tmpfs /tmp:size=64m -e KONG_DATABASE=off -e KONG_DECLARATIVE_CONFIG=/etc/kong/wai.yml \
    -e KONG_PREFIX=/tmp/kong -e KONG_PROXY_LISTEN=127.0.0.1:54321 -e KONG_ADMIN_LISTEN=off -e KONG_NGINX_WORKER_PROCESSES=1 \
    -e KONG_DNS_ORDER=LAST,A -e KONG_ANONYMOUS_REPORTS=off "$(ref gateway)" >/dev/null
  docker cp "$H/kong.yml" "wai-$ID-gateway:/etc/kong/wai.yml"
  docker start "wai-$ID-gateway" >/dev/null
  local code=
  for _ in $(seq 1 60); do
    code=$(run_t curl -s -o /dev/null -m 2 -w '%{http_code}' "$API/auth/v1/health" || true)
    [[ $code == 200 ]] && break; sleep 1
  done
  [[ $code == 200 ]] || die "gateway not routing"
  echo "healthy gateway (API origin $API)"
}

start_host() { # edge | static: sandboxed transient service in the namespace and slice, capped log
  local svc=$1 r cmd envf P
  if [[ $svc == edge ]]; then
    r=e envf=$RUN/secrets/edge.env
    cmd=("$TOOLS/node_modules/@deno/linux-x64-glibc/deno" run --cached-only --node-modules-dir=none --no-lock --allow-env
      --allow-read="$REPO" --allow-net "$REPO/supabase/functions/werkstatt-ai/index.ts")
  else
    r=w envf=$RUN/secrets/static.env
    cmd=("$NODE_BIN/node" "$REPO/tests/wai/staging/static.mjs" "$REPO")
  fi
  props "$r" ns
  systemctl reset-failed "wai$ID-$svc" 2>/dev/null || true
  systemd-run --quiet --unit="wai$ID-$svc" --collect "${P[@]}" -p EnvironmentFile="$envf" \
    -p Environment="DENO_DIR=$SCR/e/deno" \
    -p StandardOutput="append:$LOGS/$svc.log" -p StandardError="append:$LOGS/$svc.log" \
    -- "${cmd[@]}"
}
wait_edge() {
  local a=
  for _ in $(seq 1 30); do
    a=$(run_t curl -s -o /dev/null -m 2 -w '%{http_code}' -X OPTIONS -H "origin: $APP" http://127.0.0.1:8000/ || true)
    [[ $a == 204 ]] && return 0; sleep 1
  done
  tail -20 "$LOGS/edge.log" | redact | sed 's/^/  | /'; die "edge not up ($a)"
}

host_services() {
  printf '%s\n' "WAI_MODE=mock" "SUPABASE_URL=$API" "SUPABASE_ANON_KEY=$(cat "$RUN/secrets/anon")" \
    "WAI_MOCK_DB_URL=postgres://wai_edge:$(cat "$RUN/secrets/edgepw")@localhost:5432/postgres" \
    "WAI_MOCK_DB_CA='$(awk 'BEGIN{ORS="\\n"}1' "$RUN/tls/ca.crt")'" "WAI_FINGERPRINT_KEY=$(cat "$RUN/secrets/fp")" \
    "WAI_MOCK_MODEL=gpt-6-luna" "WAI_ORIGIN=$APP" >"$RUN/secrets/edge.env"
  printf '%s\n' "WAI_STATIC_API=$API" "WAI_STATIC_ANON=$(cat "$RUN/secrets/anon")" >"$RUN/secrets/static.env"
  chmod 600 "$RUN/secrets/edge.env" "$RUN/secrets/static.env"
  start_host edge
  start_host static
  wait_edge
  local b=
  for _ in $(seq 1 30); do
    b=$(run_t curl -s -o /dev/null -m 2 -w '%{http_code}' "$APP/index.html" || true)
    [[ $b == 200 ]] && break; sleep 1
  done
  [[ $b == 200 ]] || { tail -20 "$LOGS/static.log" | redact | sed 's/^/  | /'; die "app not up ($b)"; }
  echo "healthy DENO-PROXY edge entrypoint (production index.ts, pinned Deno 2.9.9, cached-only), PWA on $APP, API on $API"
}

inspect() {
  local dbid dbns; dbid=$(docker inspect -f '{{.Id}}' "$DB"); dbns=$(readlink "/proc/$(pid)/ns/net")
  local n=0
  for c in $(docker ps -q --filter "label=wai.run=$ID"); do
    local name mode ports priv mounts cp
    name=$(docker inspect -f '{{.Name}}' "$c"); mode=$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$c")
    ports=$(docker inspect -f '{{json .HostConfig.PortBindings}} {{json .NetworkSettings.Ports}}' "$c")
    priv=$(docker inspect -f '{{.HostConfig.Privileged}} {{.HostConfig.PublishAllPorts}} {{json .HostConfig.SecurityOpt}}' "$c")
    mounts=$(docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Source}}->{{.Destination}} {{end}}' "$c")
    cp=$(docker inspect -f '{{.State.Pid}}' "$c")
    if [[ $c == "${dbid:0:12}"* ]]; then
      [[ $mode == none ]] || die "$name network $mode"
      [[ $mounts == "bind:$MNT/db/pgdata->/var/lib/postgresql/data " ]] || die "$name mounts: $mounts"
    else
      [[ $mode == "container:$dbid" ]] || die "$name network $mode"
      [[ -z $mounts ]] || die "$name mounts: $mounts"
    fi
    [[ $(readlink "/proc/$cp/ns/net") == "$dbns" ]] || die "$name in another network namespace"
    [[ $ports =~ ^(\{\}|null)\ (\{\}|null)$ ]] || die "$name ports $ports"
    [[ $priv == 'false false '* && $priv == *'"no-new-privileges'* ]] || die "$name privileged/no-new-privileges: $priv"
    echo "isolated $name netns=$dbns network=${mode%%:*} ports=none privileged=false no-new-privileges mounts=${mounts:-none}"
    n=$((n + 1))
  done
  ((n == 5)) || die "expected 5 containers, found $n"
  local hostmnt; hostmnt=$(readlink /proc/1/ns/mnt)
  for svc in edge:e static:w; do
    local u=${svc%%:*} r=${svc#*:} mp
    mp=$(systemctl show -p MainPID --value "wai$ID-$u")
    [[ $mp =~ ^[1-9][0-9]*$ ]] || die "$u not running"
    [[ $(readlink "/proc/$mp/ns/net") == "$dbns" ]] || die "$u not in the stack namespace"
    [[ $(readlink "/proc/$mp/ns/mnt") != "$hostmnt" ]] || die "$u shares the host mount namespace"
    [[ $(stat -c %u "/proc/$mp") == "$(uidof "$r")" ]] || die "$u not running as wai$ID$r"
    grep -q '^NoNewPrivs:[[:space:]]*1' "/proc/$mp/status" || die "$u without no_new_privs"
    grep -q '^CapEff:[[:space:]]*0000000000000000' "/proc/$mp/status" || die "$u has capabilities"
    grep -q '^CapBnd:[[:space:]]*0000000000000000' "/proc/$mp/status" || die "$u has a capability bounding set"
    [[ $(awk '/^Groups:/{print NF-1}' "/proc/$mp/status") == 0 ]] || die "$u has supplementary groups"
    # Enforced mount allowlist, checked from inside the service's own mount namespace as its own UID.
    local ru rg; ru=$(uidof "$r") rg=$(gidof "$r")
    for deny in /run/docker.sock "$RUN/docker.sock" "$RUN/secrets/pg" "$SCR/t/secrets/pg" /etc/shadow "$MNT/db/pgdata"; do
      if nsenter --mount="/proc/$mp/ns/mnt" -- setpriv --reuid="$ru" --regid="$rg" --clear-groups -- head -c1 "$deny" >/dev/null 2>&1; then
        die "$u can read $deny"
      fi
    done
    if nsenter --mount="/proc/$mp/ns/mnt" -- setpriv --reuid="$ru" --regid="$rg" --clear-groups -- touch "$REPO/.wai-write-probe" 2>/dev/null; then
      die "$u can write the checkout copy"
    fi
    nsenter --mount="/proc/$mp/ns/mnt" -- setpriv --reuid="$ru" --regid="$rg" --clear-groups -- touch "$SCR/$r/tmp/.wai-write-probe" ||
      die "$u cannot write its own scratch tree"
    echo "isolated host service $u: netns=$dbns own mount namespace, uid wai$ID$r, no_new_privs, no capabilities, no groups; sockets/secrets/db unreadable, checkout read-only, own scratch writable"
  done
}

case ${1:-} in
  pull) pull ;;
  up) up; host_services ;;
  inspect) inspect ;;
  restart-edge) start_host edge; wait_edge; echo "edge restarted" ;;
  run-t) shift; run_t "$@" ;;
  acquire-t) shift; acquire t "$@" ;;
  acquire-e) shift; acquire e "$@" ;;
  *) die "usage: stack.sh pull|up|inspect|restart-edge|run-t <cmd...>|acquire-t <cmd...>|acquire-e <cmd...>" ;;
esac
