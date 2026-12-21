#!/usr/bin/env bash
# P1-8 staging harness: hard, job-owned resource limits. Runs as root (sudo) on the GitHub-hosted runner.
#   names        print the run's resource names (no root needed; used by the regression test)
#   storage-up   preallocated ext4 loop filesystems: data 20 GiB (daemon roots, state, exec, temp, logs, tools),
#                db 4 GiB, scratch 2 GiB (noexec); host keeps >= 8 GiB free; root-owned ownership markers;
#                dedicated unprivileged test user wai<id> without supplementary groups
#   slice-up     flat systemd slice wai<id>.slice (no dash: systemd would nest dash names under a parent slice):
#                MemoryMax 10 GiB, swap 0, CPUQuota 300 %, TasksMax 4096; verified at its actual ControlGroup
#   daemon-up    dedicated containerd + dockerd inside the slice; every root, state, exec and temp directory on the
#                data filesystem; root-only sockets; no bridge/iptables; systemd cgroup parent = the slice
#   selftest     before any pull: ENOSPC beyond each cap, slice limits, daemons and a scope inside the slice
#   cgroups      after start: every container, every shim and every host test process is inside the slice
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
IMG=${WAI_IMG_DIR:-${RUNNER_TEMP:-/nonexistent}/wai-$ID}
RUN=/run/wai-$ID
MNT=$RUN/mnt
DATA=$MNT/data
SLICE=wai$ID.slice
CGROUP=/sys/fs/cgroup/$SLICE
USER_NAME=wai$ID
SOCK=$RUN/docker.sock
MARK="wai-staging run $ID"

if [[ ${1:-} == names ]]; then
  printf 'slice=%s cgroup=%s user=%s run=%s\n' "$SLICE" "$CGROUP" "$USER_NAME" "$RUN"
  exit 0
fi
die() { echo "LIMITS FAILED: $*" >&2; exit 1; }
[[ $(id -u) == 0 ]] || die "must run as root"
avail() { df -B1 --output=avail "$1" | tail -1 | tr -d ' '; }
owned() { [[ -f $1/.wai-owner && ! -L $1/.wai-owner && $(stat -c %u "$1/.wai-owner") == 0 && $(cat "$1/.wai-owner") == "$MARK" ]]; }
mark() { # create a fresh directory (must not exist) and stamp it as owned by this run
  mkdir -m 0755 -- "$1" || die "$1 already exists or cannot be created"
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
  if [[ "${WAI_LOCAL_TEST:-}" != 1 ]]; then
    ! id "$USER_NAME" >/dev/null 2>&1 || die "user $USER_NAME exists"
    useradd --system --no-create-home --home-dir "$MNT/scratch/home" --shell /usr/sbin/nologin --user-group "$USER_NAME"
    printf '%s' "$USER_NAME" >"$RUN/.wai-user"
  fi
  local uid=${WAI_LOCAL_UID:-$(id -u "$USER_NAME")} gid=${WAI_LOCAL_GID:-$(id -g "$USER_NAME")}
  install -d -o "$uid" -g "$gid" -m 0700 "$MNT/scratch/home" "$MNT/scratch/tmp" "$MNT/scratch/deno" \
    "$MNT/scratch/npm-cache" "$MNT/scratch/secrets"
  install -d -o "$uid" -g "$gid" -m 0755 "$DATA/tools"
  install -d -m 0711 "$DATA/containerd" "$DATA/containerd-state" "$DATA/docker" "$DATA/exec" "$DATA/tmp" "$DATA/logs"
  mkdir -p "$MNT/db/pgdata"
  local after; after=$(avail "$IMG")
  ((after >= KEEP_FREE)) || die "host free after allocation $after < $KEEP_FREE"
  echo "storage: data=$DATA_SIZE db=$DB_SIZE scratch=$SCRATCH_SIZE preallocated; host free before=$before after=$after (keep >= $KEEP_FREE); test user $USER_NAME uid=$uid no supplementary groups"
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
  local n=0 pid
  for c in $(docker -H "unix://$SOCK" ps -q --filter "label=wai.run=$ID"); do
    pid=$(docker -H "unix://$SOCK" inspect -f '{{.State.Pid}}' "$c")
    in_slice "$pid" || die "container $c outside slice"
    n=$((n + 1))
  done
  ((n >= 5)) || die "expected at least 5 containers, found $n"
  local shims=0
  for pid in $(pgrep -f "containerd-shim.*-address $RUN/containerd.sock" || true); do
    in_slice "$pid" || die "shim $pid outside slice"
    shims=$((shims + 1))
  done
  ((shims >= 1)) || die "no shim found"
  for u in edge static; do in_slice "$(systemctl show -p MainPID --value "wai$ID-$u")" || die "$u outside slice"; done
  echo "cgroups: $n containers, $shims shims, edge and static processes all in $SLICE; tasks=$(cat "$CGROUP/pids.current") memory=$(cat "$CGROUP/memory.current")"
}

down() {
  local rc=0
  if ! owned "$RUN"; then echo "down: $RUN not owned by this run, no daemons/slice/user touched"; fi
  if owned "$RUN"; then
    if [[ -S $SOCK ]]; then
      local ids; ids=$(docker -H "unix://$SOCK" ps -aq --filter "label=wai.run=$ID") || rc=1
      [[ -z $ids ]] || docker -H "unix://$SOCK" rm -f $ids >/dev/null || rc=1
    fi
    for u in edge static dockerd containerd; do
      if systemctl is-active --quiet "wai$ID-$u" 2>/dev/null; then systemctl stop "wai$ID-$u" || rc=1; fi
    done
    if [[ -e /run/systemd/system/$SLICE ]] && grep -qx "# $MARK" "/run/systemd/system/$SLICE"; then
      systemctl stop "$SLICE" || rc=1
      rm -f "/run/systemd/system/$SLICE" && systemctl daemon-reload || rc=1
    fi
    for m in data db scratch; do
      if mountpoint -q "$MNT/$m"; then umount "$MNT/$m" || rc=1; fi
    done
    if [[ -f $RUN/.wai-user ]]; then
      local u; u=$(cat "$RUN/.wai-user")
      if [[ $u == "$USER_NAME" ]] && id "$u" >/dev/null 2>&1; then
        pkill -KILL -u "$u" 2>/dev/null || true
        userdel "$u" || rc=1
      fi
    fi
  fi
  # Recursive deletion only of owned directories and only when nothing below them is mounted.
  for d in "$RUN" "$IMG"; do
    [[ -e $d ]] || continue
    owned "$d" || { echo "down: $d not owned by this run, kept"; continue; }
    if findmnt -rno TARGET | grep -q "^$d\(/\|$\)"; then echo "down: mounts remain below $d, kept"; rc=1; continue; fi
    if losetup -nO BACK-FILE | grep -q "^$d/"; then echo "down: loop devices still use files in $d, kept"; rc=1; continue; fi
    rm -rf --one-file-system -- "$d" || rc=1
  done
  ((rc == 0)) || die "cleanup incomplete"
  echo "down: owned daemons, containers, slice, mounts, test user and directories removed"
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
