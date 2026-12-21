#!/usr/bin/env bash
# P1-8 staging harness: hard, job-owned resource limits. Runs as root (sudo) on the GitHub-hosted runner.
#   storage-up   preallocated ext4 loop filesystems: data 20 GiB (dockerd+containerd+unpack), db 4 GiB, scratch 2 GiB;
#                host must keep >= 8 GiB free afterwards
#   slice-up     systemd slice wai-<id>.slice: MemoryMax 10 GiB, swap 0, CPUQuota 300 %, TasksMax 4096
#   daemon-up    dedicated containerd + dockerd inside the slice, all state on the data filesystem, own sockets,
#                no bridge, no iptables, systemd cgroup parent = the slice. The runner's own Docker is never touched.
#   selftest     proves the limits before any pull (ENOSPC on db/scratch, cgroup files, slice membership, daemon roots)
#   down         removes only what this run created; any failure is reported and makes the step fail
# Every command is checked (set -euo pipefail); nothing is pruned outside the run's own resources.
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
IMG=${WAI_IMG_DIR:-${RUNNER_TEMP:?}/wai-$ID}
RUN=/run/wai-$ID
MNT=$RUN/mnt
SLICE=wai-$ID.slice
SOCK=$RUN/docker.sock
OWNER_UID=${SUDO_UID:?run via sudo} OWNER_GID=${SUDO_GID:?run via sudo}

die() { echo "LIMITS FAILED: $*" >&2; exit 1; }
[[ $(id -u) == 0 ]] || die "must run as root"
avail() { df -B1 --output=avail "$1" | tail -1 | tr -d ' '; }

storage_up() {
  [[ ! -e "$RUN" && ! -e "$IMG" ]] || die "run directories already exist"
  local before need
  mkdir -p "$IMG"
  before=$(avail "$IMG")
  need=$((DATA_SIZE + DB_SIZE + SCRATCH_SIZE + KEEP_FREE))
  ((before >= need)) || die "host free $before < required $need"
  mkdir -p "$MNT"
  for spec in "data:$DATA_SIZE" "db:$DB_SIZE" "scratch:$SCRATCH_SIZE"; do
    local name=${spec%%:*} size=${spec#*:}
    fallocate -l "$size" "$IMG/$name.img"
    mkfs.ext4 -q -F -m 0 -L "wai-$name" "$IMG/$name.img"
    mkdir -p "$MNT/$name"
    local opts=loop,nosuid,nodev
    [[ $name == data ]] || opts=$opts,noexec
    mount -o "$opts" "$IMG/$name.img" "$MNT/$name"
    local total; total=$(df -B1 --output=size "$MNT/$name" | tail -1 | tr -d ' ')
    ((total <= size)) || die "$name filesystem larger than its cap"
    ((total >= size * 8 / 10)) || die "$name filesystem unexpectedly small"
  done
  chown "$OWNER_UID:$OWNER_GID" "$MNT/scratch"
  install -d -o "$OWNER_UID" -g "$OWNER_GID" "$MNT/data/tools"
  mkdir -p "$MNT/db/pgdata" "$MNT/db/storage"
  local after; after=$(avail "$IMG")
  ((after >= KEEP_FREE)) || die "host free after allocation $after < $KEEP_FREE"
  echo "storage: data=$DATA_SIZE db=$DB_SIZE scratch=$SCRATCH_SIZE preallocated; host free before=$before after=$after (keep >= $KEEP_FREE)"
}

slice_up() {
  [[ -d /sys/fs/cgroup && $(stat -fc %T /sys/fs/cgroup) == cgroup2fs ]] || die "cgroup v2 required"
  [[ ! -e /run/systemd/system/$SLICE ]] || die "slice exists"
  cat >"/run/systemd/system/$SLICE" <<EOF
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
  local cg=/sys/fs/cgroup/$SLICE
  [[ $(cat "$cg/memory.max") == $((10 * GIB)) ]] || die "memory.max not enforced"
  [[ $(cat "$cg/memory.swap.max") == 0 ]] || die "memory.swap.max not 0"
  [[ $(cat "$cg/cpu.max") == "300000 100000" ]] || die "cpu.max not 3 CPUs"
  [[ $(cat "$cg/pids.max") == 4096 ]] || die "pids.max not enforced"
  echo "slice: $SLICE memory.max=$(cat "$cg/memory.max") swap.max=0 cpu.max=$(cat "$cg/cpu.max") pids.max=4096"
}

daemon_up() {
  local sys_before; sys_before=$(systemctl show -p MainPID --value docker 2>/dev/null || echo none)
  mkdir -p "$RUN/containerd-state" "$RUN/exec" "$MNT/data/containerd" "$MNT/data/docker"
  cat >"$RUN/containerd.toml" <<EOF
version = 2
root = "$MNT/data/containerd"
state = "$RUN/containerd-state"
disabled_plugins = ["io.containerd.grpc.v1.cri"]
[grpc]
  address = "$RUN/containerd.sock"
[ttrpc]
  address = "$RUN/containerd.sock.ttrpc"
EOF
  echo '{}' >"$RUN/daemon.json"
  systemd-run --quiet --unit="wai-$ID-containerd" --slice="$SLICE" --property=KillMode=mixed --collect \
    containerd --config "$RUN/containerd.toml"
  for _ in $(seq 1 50); do [[ -S $RUN/containerd.sock ]] && break; sleep 0.2; done
  [[ -S $RUN/containerd.sock ]] || die "containerd socket missing"
  systemd-run --quiet --unit="wai-$ID-dockerd" --slice="$SLICE" --property=KillMode=mixed --collect \
    dockerd --config-file "$RUN/daemon.json" --data-root "$MNT/data/docker" --exec-root "$RUN/exec" \
    --pidfile "$RUN/dockerd.pid" -H "unix://$SOCK" --group root --containerd "$RUN/containerd.sock" \
    --bridge=none --iptables=false --ip6tables=false --ip-forward=false --ip-masq=false --userland-proxy=false \
    --exec-opt native.cgroupdriver=systemd --cgroup-parent "$SLICE" --storage-driver overlay2 \
    --max-concurrent-downloads 3 --log-driver json-file --log-opt max-size=1m --log-opt max-file=1 --no-new-privileges
  for _ in $(seq 1 100); do docker -H "unix://$SOCK" info >/dev/null 2>&1 && break; sleep 0.2; done
  local root driver cgd
  root=$(docker -H "unix://$SOCK" info --format '{{.DockerRootDir}}')
  driver=$(docker -H "unix://$SOCK" info --format '{{.Driver}}')
  cgd=$(docker -H "unix://$SOCK" info --format '{{.CgroupDriver}}')
  [[ $root == "$MNT/data/docker" && $driver == overlay2 && $cgd == systemd ]] || die "dedicated daemon misconfigured"
  [[ -z $(docker -H "unix://$SOCK" network ls --filter driver=bridge -q) ]] || die "bridge network present"
  [[ -z $(docker -H "unix://$SOCK" ps -aq) && -z $(docker -H "unix://$SOCK" images -q) ]] || die "dedicated daemon not empty"
  [[ $(systemctl show -p MainPID --value docker 2>/dev/null || echo none) == "$sys_before" ]] || die "runner docker changed"
  grep -q "/$SLICE/" "/proc/$(cat "$RUN/dockerd.pid")/cgroup" || die "dockerd not in slice"
  echo "daemon: root=$root driver=$driver cgroup=$cgd socket=$SOCK; runner docker untouched (MainPID $sys_before)"
}

selftest() {
  local f size
  for m in data db scratch; do mountpoint -q "$MNT/$m" || die "$m not mounted"; done
  for m in db scratch; do
    f="$MNT/$m/over"
    size=$(df -B1 --output=size "$MNT/$m" | tail -1 | tr -d ' ')
    [[ $size =~ ^[0-9]+$ ]] || die "$m size unreadable"
    # A small write must succeed (tool works), then one byte beyond the filesystem size must fail with ENOSPC.
    fallocate -l 1048576 "$f" || die "$m small write failed"
    rm -f "$f"
    if fallocate -l $((size + 1048576)) "$f" 2>"$RUN/selftest.err"; then rm -f "$f"; die "$m accepted more than its size"; fi
    grep -q 'No space left on device' "$RUN/selftest.err" || die "$m oversize write failed for another reason"
    rm -f "$f"
  done
  echo "selftest: db and scratch refuse writes beyond their size"
  if [[ "${WAI_LOCAL_TEST:-}" == 1 ]]; then return; fi
  systemd-run --quiet --scope --slice="$SLICE" cat /proc/self/cgroup | grep -q "/$SLICE/" || die "scope not in slice"
  echo "selftest: processes started with systemd-run --scope join $SLICE"
}

down() {
  local rc=0
  if [[ -S $SOCK ]]; then
    local ids; ids=$(docker -H "unix://$SOCK" ps -aq) || rc=1
    [[ -z $ids ]] || docker -H "unix://$SOCK" rm -f $ids >/dev/null || rc=1
  fi
  for u in edge static dockerd containerd; do
    if systemctl is-active --quiet "wai-$ID-$u" 2>/dev/null; then systemctl stop "wai-$ID-$u" || rc=1; fi
  done
  for m in data db scratch; do
    if mountpoint -q "$MNT/$m"; then umount "$MNT/$m" || rc=1; fi
  done
  if [[ -e /run/systemd/system/$SLICE ]]; then
    systemctl stop "$SLICE" || rc=1
    rm -f "/run/systemd/system/$SLICE" && systemctl daemon-reload || rc=1
  fi
  rm -rf -- "$IMG" "$RUN" || rc=1
  for m in data db scratch; do ! mountpoint -q "$MNT/$m" 2>/dev/null || rc=1; done
  [[ ! -e $IMG && ! -e $RUN ]] || rc=1
  ((rc == 0)) || die "cleanup incomplete"
  echo "down: run-owned daemons, mounts, images, slice removed"
}

case ${1:-} in
  storage-up) storage_up ;;
  slice-up) slice_up ;;
  daemon-up) daemon_up ;;
  selftest) selftest ;;
  down) down ;;
  *) die "usage: limits.sh storage-up|slice-up|daemon-up|selftest|down" ;;
esac
