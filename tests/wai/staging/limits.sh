#!/usr/bin/env bash
# P1-8 staging harness: hard, job-owned resource limits. Runs as root (sudo) on the GitHub-hosted runner.
#   names        print the run's resource names (no root needed; used by the regression test)
#   storage-up   preallocated ext4 loop filesystems: data 20 GiB (daemon roots, state, exec, temp, logs, tools),
#                db 4 GiB, scratch 2 GiB (noexec); host keeps >= 8 GiB free; root-owned ownership markers in
#                canonical root-owned directories; three unprivileged users without supplementary groups:
#                wai<id>t (suite and browser), wai<id>e (Edge entrypoint), wai<id>w (PWA static server)
#   slice-up     flat systemd slice wai<id>.slice (no dash: systemd would nest dash names under a parent slice):
#                MemoryMax 10 GiB, swap 0, CPUQuota 300 %, TasksMax 4096; verified at its actual ControlGroup
#   daemon-up    dedicated containerd + dockerd inside the slice; every root, state, exec and temp directory on the
#                data filesystem; root-only sockets; no bridge/iptables; systemd cgroup parent = the slice
#   selftest     before any pull: ENOSPC beyond each cap, slice limits, daemons and a scope inside the slice
#   cgroups      after start/restart: exactly the expected containers, one shim each, daemons and host services,
#                all inside the slice and running as their expected users
#   down         removes only resources carrying this run's ownership markers; refuses recursive deletion while
#                anything is still mounted below the run directories; any failure fails the step
set -euo pipefail
shopt -s inherit_errexit

ID=${WAI_ID:?WAI_ID required}
[[ "$ID" =~ ^[0-9]{1,20}$ ]] || { echo "bad WAI_ID"; exit 1; }
GIB=$((1024 * 1024 * 1024))
DATA_SIZE=$((20 * GIB)) DB_SIZE=$((4 * GIB)) SCRATCH_SIZE=$((2 * GIB)) KEEP_FREE=$((8 * GIB))
if [[ "${WAI_LOCAL_TEST:-}" == 1 ]]; then
  [[ "${GITHUB_ACTIONS:-}" != true ]] || { echo "size override refused in CI"; exit 1; }
  DATA_SIZE=$((64 << 20)) DB_SIZE=$((32 << 20)) SCRATCH_SIZE=$((32 << 20)) KEEP_FREE=$((64 << 20))
fi
# Loop images live in a root-owned location (not RUNNER_TEMP, whose parents belong to the runner user).
IMG=${WAI_IMG_DIR:-/var/lib/wai-staging-$ID}
RUN=/run/wai-$ID
MNT=$RUN/mnt
DATA=$MNT/data
SLICE=wai$ID.slice
CGROUP=/sys/fs/cgroup/$SLICE
USER_NAME=wai$ID
USERS=("wai${ID}t" "wai${ID}e" "wai${ID}w")
SIGNALS=$RUN/signals
SOCK=$RUN/docker.sock
MARK="wai-staging run $ID"

if [[ ${1:-} == names ]]; then
  printf 'slice=%s cgroup=%s users=%s run=%s img=%s\n' "$SLICE" "$CGROUP" "${USERS[*]}" "$RUN" "$IMG"
  exit 0
fi
die() { echo "LIMITS FAILED: $*" >&2; exit 1; }
[[ $(id -u) == 0 ]] || die "must run as root"
avail() { df -B1 --output=avail "$1" | tail -1 | tr -d ' '; }
# Canonical ownership: the directory is not a symlink, resolves to itself, is root-owned and not group/world
# writable; every ancestor is root-owned and not writable by others (sticky world-writable /tmp-like parents allowed);
# the marker is a regular root-owned file with the exact run text.
safe_parents() { # every ancestor root-owned, no symlink; writable by others only if sticky (like /tmp)
  local a=$1 m
  while :; do
    [[ ! -L $a && -d $a && $(stat -c %u "$a") == 0 ]] || return 1
    m=$((8#$(stat -c %a "$a")))
    (( (m & 8#1000) != 0 || (m & 8#022) == 0 )) || return 1
    [[ $a == / ]] && return 0
    a=$(dirname -- "$a")
  done
}
safe_dir() {
  local d=$1
  [[ -d $d && ! -L $d && $(readlink -f -- "$d") == "$d" ]] || return 1
  [[ $(stat -c %u "$d") == 0 ]] && (( (8#$(stat -c %a "$d") & 8#022) == 0 )) || return 1
  safe_parents "$(dirname -- "$d")"
}
owned() { safe_dir "$1" && [[ -f $1/.wai-owner && ! -L $1/.wai-owner && $(stat -c %u "$1/.wai-owner") == 0 && $(cat "$1/.wai-owner") == "$MARK" ]]; }
mark() { # create a fresh directory (must not exist) and stamp it as owned by this run
  safe_parents "$(dirname -- "$1")" || die "parents of $1 are not root-owned and safe"
  mkdir -m 0755 -- "$1" || die "$1 already exists or cannot be created"
  safe_dir "$1" || die "$1 is not a canonical root-owned directory with safe parents"
  printf '%s' "$MARK" >"$1/.wai-owner" && chmod 0400 "$1/.wai-owner"
}

storage_up() {
  local before need
  mark "$IMG"
  mark "$RUN"
  before=$(avail "$IMG")
  need=$((DATA_SIZE + DB_SIZE + SCRATCH_SIZE + KEEP_FREE))
  ((before >= need)) || die "host free $before < required $need"
  mkdir "$MNT"
  for spec in "data:$DATA_SIZE" "db:$DB_SIZE" "scratch:$SCRATCH_SIZE"; do
    local name=${spec%%:*} size=${spec#*:} total
    fallocate -l "$size" "$IMG/$name.img"
    mkfs.ext4 -q -F -m 0 -L "wai-$name" "$IMG/$name.img"
    mkdir "$MNT/$name"
    local opts=loop,nosuid,nodev
    [[ $name == data ]] || opts=$opts,noexec
    mount -o "$opts" "$IMG/$name.img" "$MNT/$name"
    total=$(df -B1 --output=size "$MNT/$name" | tail -1 | tr -d ' ')
    ((total <= size)) || die "$name filesystem larger than its cap"
    ((total >= size * 8 / 10)) || die "$name filesystem unexpectedly small"
  done
  local u
  for u in "${USERS[@]}"; do
    if [[ "${WAI_LOCAL_TEST:-}" != 1 ]]; then
      ! id "$u" >/dev/null 2>&1 || die "user $u exists"
      useradd --system --no-create-home --home-dir "$MNT/scratch/${u: -1}/home" --shell /usr/sbin/nologin --user-group "$u"
      printf '%s\n' "$u" >>"$RUN/.wai-users"
    fi
  done
  # Per-identity writable trees on the capped scratch filesystem (0700, owned by that identity only).
  for u in "${USERS[@]}"; do
    local r=${u: -1} uid gid
    uid=${WAI_LOCAL_UID:-$(id -u "$u")} gid=${WAI_LOCAL_GID:-$(id -g "$u")}
    install -d -o "$uid" -g "$gid" -m 0700 "$MNT/scratch/$r" "$MNT/scratch/$r/home" "$MNT/scratch/$r/tmp"
  done
  local tu tg eu eg
  tu=${WAI_LOCAL_UID:-$(id -u "wai${ID}t")} tg=${WAI_LOCAL_GID:-$(id -g "wai${ID}t")}
  eu=${WAI_LOCAL_UID:-$(id -u "wai${ID}e")} eg=${WAI_LOCAL_GID:-$(id -g "wai${ID}e")}
  install -d -o "$tu" -g "$tg" -m 0700 "$MNT/scratch/t/out" "$MNT/scratch/t/out/lifecycle" "$MNT/scratch/t/secrets" "$MNT/scratch/t/npm-cache"
  install -d -o "$eu" -g "$eg" -m 0700 "$MNT/scratch/e/deno"
  install -d -o "$tu" -g "$tg" -m 0755 "$DATA/tools"
  install -d -m 0711 "$DATA/containerd" "$DATA/containerd-state" "$DATA/docker" "$DATA/exec" "$DATA/tmp"
  install -d -m 0700 "$DATA/logs"
  # Root-only signal directory for the worker-kill handshake (root never writes into user-controlled paths).
  install -d -m 0755 "$SIGNALS"
  mkdir -p "$MNT/db/pgdata"
  # Each identity must be able to write exactly its own tree (verified as that UID).
  if [[ "${WAI_LOCAL_TEST:-}" != 1 ]]; then
    for u in "${USERS[@]}"; do
      setpriv --reuid="$(id -u "$u")" --regid="$(id -g "$u")" --clear-groups -- touch "$MNT/scratch/${u: -1}/tmp/.w" ||
        die "$u cannot write its scratch tree"
      for o in "${USERS[@]}"; do
        [[ $o == "$u" ]] && continue
        if setpriv --reuid="$(id -u "$u")" --regid="$(id -g "$u")" --clear-groups -- touch "$MNT/scratch/${o: -1}/tmp/.x" 2>/dev/null; then
          die "$u can write into $o's scratch tree"
        fi
      done
    done
  fi
  local after; after=$(avail "$IMG")
  ((after >= KEEP_FREE)) || die "host free after allocation $after < $KEEP_FREE"
  echo "storage: data=$DATA_SIZE db=$DB_SIZE scratch=$SCRATCH_SIZE preallocated at $IMG; host free before=$before after=$after (keep >= $KEEP_FREE); users ${USERS[*]} without supplementary groups, each limited to its own scratch tree"
}

slice_up() {
  [[ $(stat -fc %T /sys/fs/cgroup) == cgroup2fs ]] || die "cgroup v2 required"
  [[ ! -e /run/systemd/system/$SLICE && ! -e $CGROUP ]] || die "slice exists"
  owned "$RUN" || die "run directory not owned"
  cat >"/run/systemd/system/$SLICE" <<EOF
# $MARK
[Slice]
MemoryAccounting=yes
MemoryMax=10G
MemorySwapMax=0
CPUAccounting=yes
CPUQuota=300%
TasksAccounting=yes
TasksMax=4096
EOF
  systemctl daemon-reload
  systemctl start "$SLICE"
  [[ $(systemctl show -p ControlGroup --value "$SLICE") == "/$SLICE" ]] || die "slice cgroup is not /$SLICE (nesting)"
  [[ $(cat "$CGROUP/memory.max") == $((10 * GIB)) ]] || die "memory.max not enforced"
  [[ $(cat "$CGROUP/memory.swap.max") == 0 ]] || die "memory.swap.max not 0"
  [[ $(cat "$CGROUP/cpu.max") == "300000 100000" ]] || die "cpu.max not 3 CPUs"
  [[ $(cat "$CGROUP/pids.max") == 4096 ]] || die "pids.max not enforced"
  echo "slice: $SLICE at $CGROUP memory.max=$(cat "$CGROUP/memory.max") swap.max=0 cpu.max=$(cat "$CGROUP/cpu.max") pids.max=4096"
}

in_slice() { [[ $1 =~ ^[1-9][0-9]*$ ]] && grep -q "^0::/$SLICE/" "/proc/$1/cgroup"; }

daemon_up() {
  owned "$RUN" || die "run directory not owned"
  local sys_before; sys_before=$(systemctl show -p MainPID --value docker 2>/dev/null || echo none)
  cat >"$RUN/containerd.toml" <<EOF
version = 2
root = "$DATA/containerd"
state = "$DATA/containerd-state"
disabled_plugins = ["io.containerd.grpc.v1.cri"]
[grpc]
  address = "$RUN/containerd.sock"
[ttrpc]
  address = "$RUN/containerd.sock.ttrpc"
EOF
  echo '{}' >"$RUN/daemon.json"
  systemd-run --quiet --unit="wai$ID-containerd" --slice="$SLICE" --property=KillMode=mixed --collect \
    --setenv=TMPDIR="$DATA/tmp" --property=StandardOutput="file:$DATA/logs/containerd.log" \
    --property=StandardError="file:$DATA/logs/containerd.log" containerd --config "$RUN/containerd.toml"
  for _ in $(seq 1 50); do [[ -S $RUN/containerd.sock ]] && break; sleep 0.2; done
  [[ -S $RUN/containerd.sock ]] || die "containerd socket missing"
  systemd-run --quiet --unit="wai$ID-dockerd" --slice="$SLICE" --property=KillMode=mixed --collect \
    --setenv=TMPDIR="$DATA/tmp" --setenv=DOCKER_TMPDIR="$DATA/tmp" \
    --property=StandardOutput="file:$DATA/logs/dockerd.log" --property=StandardError="file:$DATA/logs/dockerd.log" \
    dockerd --config-file "$RUN/daemon.json" --data-root "$DATA/docker" --exec-root "$DATA/exec" \
    --pidfile "$RUN/dockerd.pid" -H "unix://$SOCK" --group root --containerd "$RUN/containerd.sock" \
    --bridge=none --iptables=false --ip6tables=false --ip-forward=false --ip-masq=false --userland-proxy=false \
    --exec-opt native.cgroupdriver=systemd --cgroup-parent "$SLICE" --storage-driver overlay2 \
    --max-concurrent-downloads 3 --log-driver json-file --log-opt max-size=1m --log-opt max-file=1 --no-new-privileges
  for _ in $(seq 1 100); do docker -H "unix://$SOCK" info >/dev/null 2>&1 && break; sleep 0.2; done
  local root driver cgd
  root=$(docker -H "unix://$SOCK" info --format '{{.DockerRootDir}}')
  driver=$(docker -H "unix://$SOCK" info --format '{{.Driver}}')
  cgd=$(docker -H "unix://$SOCK" info --format '{{.CgroupDriver}}')
  [[ $root == "$DATA/docker" && $driver == overlay2 && $cgd == systemd ]] || die "dedicated daemon misconfigured"
  [[ -z $(docker -H "unix://$SOCK" network ls --filter driver=bridge -q) ]] || die "bridge network present"
  [[ -z $(docker -H "unix://$SOCK" ps -aq) && -z $(docker -H "unix://$SOCK" images -q) ]] || die "dedicated daemon not empty"
  [[ $(stat -c '%U:%G %a' "$SOCK") == 'root:root 660' ]] || die "daemon socket not root-only"
  [[ $(systemctl show -p MainPID --value docker 2>/dev/null || echo none) == "$sys_before" ]] || die "runner docker changed"
  for u in containerd dockerd; do in_slice "$(systemctl show -p MainPID --value "wai$ID-$u")" || die "$u not in slice"; done
  echo "daemon: root=$root driver=$driver cgroup=$cgd socket=$SOCK (root:root 660); state/exec/tmp/logs on data fs; runner docker untouched"
}

selftest() {
  local f size
  for m in data db scratch; do mountpoint -q "$MNT/$m" || die "$m not mounted"; done
  for m in data db scratch; do
    f="$MNT/$m/.wai-over"
    size=$(df -B1 --output=size "$MNT/$m" | tail -1 | tr -d ' ')
    [[ $size =~ ^[0-9]+$ ]] || die "$m size unreadable"
    fallocate -l 1048576 "$f" || die "$m small write failed"
    rm -f "$f"
    if fallocate -l $((size + 1048576)) "$f" 2>"$RUN/selftest.err"; then rm -f "$f"; die "$m accepted more than its size"; fi
    grep -q 'No space left on device' "$RUN/selftest.err" || die "$m oversize write failed for another reason"
    rm -f "$f"
  done
  echo "selftest: data, db and scratch refuse writes beyond their size (ENOSPC)"
  [[ "${WAI_LOCAL_TEST:-}" == 1 ]] && return 0
  systemd-run --quiet --scope --slice="$SLICE" cat /proc/self/cgroup | grep -q "^0::/$SLICE/" || die "scope not in slice"
  for u in containerd dockerd; do in_slice "$(systemctl show -p MainPID --value "wai$ID-$u")" || die "$u not in slice"; done
  echo "selftest: daemons and transient scopes are inside $SLICE"
}

cgroups() {
  # Exactly the five expected containers, one shim each, both daemons, and the host services as their own users.
  local want="db gateway gotrue postgrest storage" got="" pid name n=0
  for c in $(docker -H "unix://$SOCK" ps -q --filter "label=wai.run=$ID"); do
    name=$(docker -H "unix://$SOCK" inspect -f '{{.Name}}' "$c"); name=${name#/wai-$ID-}
    pid=$(docker -H "unix://$SOCK" inspect -f '{{.State.Pid}}' "$c")
    in_slice "$pid" || die "container $name outside slice"
    got="$got $name"; n=$((n + 1))
  done
  [[ $(tr ' ' '\n' <<<"$got" | sed '/^$/d' | sort | paste -sd ' ') == "$want" ]] || die "containers: [$got] expected [$want]"
  local shims; shims=$(pgrep -f -- "containerd-shim-runc-v2 .*-address $RUN/containerd.sock" | sort -u) || die "no shims"
  [[ $(wc -l <<<"$shims") == "$n" ]] || die "expected $n shims, found $(wc -l <<<"$shims")"
  for pid in $shims; do in_slice "$pid" || die "shim $pid outside slice"; done
  for u in containerd dockerd; do in_slice "$(systemctl show -p MainPID --value "wai$ID-$u")" || die "$u outside slice"; done
  local svc user
  for svc in edge:e static:w; do
    pid=$(systemctl show -p MainPID --value "wai$ID-${svc%%:*}")
    in_slice "$pid" || die "${svc%%:*} outside slice"
    user=$(stat -c %U "/proc/$pid")
    [[ $user == "wai$ID${svc#*:}" ]] || die "${svc%%:*} runs as $user"
  done
  echo "cgroups: containers [$want], $n shims, daemons, edge (wai${ID}e) and static (wai${ID}w) all in $SLICE; tasks=$(cat "$CGROUP/pids.current") memory=$(cat "$CGROUP/memory.current")"
}

down() {
  local rc=0
  if ! owned "$RUN"; then echo "down: $RUN not a canonical directory owned by this run; daemons, slice and users untouched"; fi
  if owned "$RUN"; then
    if [[ -S $SOCK ]]; then
      local ids; ids=$(docker -H "unix://$SOCK" ps -aq --filter "label=wai.run=$ID") || rc=1
      [[ -z $ids ]] || docker -H "unix://$SOCK" rm -f $ids >/dev/null || rc=1
    fi
    for u in edge static dockerd containerd; do
      if systemctl is-active --quiet "wai$ID-$u" 2>/dev/null; then systemctl stop "wai$ID-$u" || rc=1; fi
    done
    if [[ -f /run/systemd/system/$SLICE && ! -L /run/systemd/system/$SLICE ]] && grep -qx "# $MARK" "/run/systemd/system/$SLICE"; then
      systemctl stop "$SLICE" || rc=1
      rm -f "/run/systemd/system/$SLICE" && systemctl daemon-reload || rc=1
    fi
    for m in data db scratch; do
      if mountpoint -q "$MNT/$m"; then umount "$MNT/$m" || rc=1; fi
    done
    if [[ -f $RUN/.wai-users ]]; then
      while read -r u; do
        [[ " ${USERS[*]} " == *" $u "* ]] || { rc=1; continue; }
        if id "$u" >/dev/null 2>&1; then pkill -KILL -u "$u" 2>/dev/null || true; userdel "$u" || rc=1; fi
      done <"$RUN/.wai-users"
    fi
  fi
  # Inventories must be read completely and successfully; on any doubt nothing is deleted.
  local mounts loops
  if ! mounts=$(findmnt -rno TARGET); then echo "down: mount table unreadable, nothing deleted"; die "cleanup incomplete"; fi
  if ! loops=$(losetup -nO BACK-FILE); then echo "down: loop table unreadable, nothing deleted"; die "cleanup incomplete"; fi
  for d in "$RUN" "$IMG"; do
    [[ -e $d || -L $d ]] || continue
    owned "$d" || { echo "down: $d not owned by this run, kept"; continue; }
    if grep -qxF -- "$d" <<<"$mounts" || grep -qF -- "$d/" <<<"$mounts"; then echo "down: mounts remain below $d, kept"; rc=1; continue; fi
    if grep -qF -- "$d/" <<<"$loops"; then echo "down: loop devices still use files in $d, kept"; rc=1; continue; fi
    rm -rf --one-file-system -- "$d" || rc=1
  done
  ((rc == 0)) || die "cleanup incomplete"
  echo "down: owned daemons, containers, slice, mounts, users and directories removed"
}

case ${1:-} in
  storage-up) storage_up ;;
  slice-up) slice_up ;;
  daemon-up) daemon_up ;;
  selftest) selftest ;;
  cgroups) cgroups ;;
  down) down ;;
  *) die "usage: limits.sh names|storage-up|slice-up|daemon-up|selftest|cgroups|down" ;;
esac
