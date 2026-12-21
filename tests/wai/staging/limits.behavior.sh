#!/usr/bin/env bash
# Behavioral regressions for limits.sh (root, real loop filesystems, scaled-down sizes; no systemd needed).
# Reproduces the review counterexamples: symlinked/unsafe directories, failing mount/loop inventories, busy mounts.
set -uo pipefail
L=$(dirname "$(readlink -f "$0")")/limits.sh
[[ $(id -u) == 0 ]] || { echo "SKIP limits.behavior: needs root"; exit 0; }
pass=0 fail=0
ok() { echo "PASS $1"; pass=$((pass + 1)); }
bad() { echo "FAIL $1"; fail=$((fail + 1)); }
BASE=$(mktemp -d /var/tmp/wai-lb.XXXXXX); chmod 0755 "$BASE"
lt() { env WAI_ID="$1" WAI_LOCAL_TEST=1 WAI_LOCAL_UID=65534 WAI_LOCAL_GID=65534 WAI_IMG_DIR="$BASE/img$1" PATH="${SHIM:+$SHIM:}$PATH" bash "$L" "${@:2}"; }
cleanup_all() { for id in 9101 9102 9103 9104 9105 9106; do lt "$id" down >/dev/null 2>&1; rm -rf "/run/wai-$id"; done; }
trap 'cleanup_all; rm -rf "$BASE"' EXIT

# 1. normal cycle
if lt 9101 storage-up >/dev/null && lt 9101 selftest >/dev/null && lt 9101 down >/dev/null &&
  [[ ! -e /run/wai-9101 && ! -e $BASE/img9101 ]]; then ok "normal up/selftest/down removes everything"; else bad "normal cycle"; fi

# 2. symlinked run directory pointing at a victim: refused, victim intact
mkdir -p "$BASE/victim" && echo keep >"$BASE/victim/file"
ln -s "$BASE/victim" /run/wai-9102
lt 9102 storage-up >/dev/null 2>&1; lt 9102 down >/dev/null 2>&1
if [[ -f $BASE/victim/file && -L /run/wai-9102 ]]; then ok "symlinked run directory refused, target untouched"; else bad "symlink"; fi
rm -f /run/wai-9102

# 3. marker forged inside a symlinked directory: still not owned
mkdir -p "$BASE/forged" && printf 'wai-staging run 9103' >"$BASE/forged/.wai-owner" && ln -s "$BASE/forged" /run/wai-9103
lt 9103 down >/dev/null 2>&1
if [[ -d $BASE/forged && -f $BASE/forged/.wai-owner ]]; then ok "forged marker behind a symlink is not owned"; else bad "forged marker"; fi
rm -f /run/wai-9103

# 4. image directory below a world-writable, non-sticky parent: refused at creation
mkdir -p "$BASE/open" && chmod 0777 "$BASE/open"
if env WAI_ID=9104 WAI_LOCAL_TEST=1 WAI_LOCAL_UID=65534 WAI_LOCAL_GID=65534 WAI_IMG_DIR="$BASE/open/img" bash "$L" storage-up >/dev/null 2>&1; then
  bad "unsafe parent accepted"
else ok "image directory below a world-writable parent refused"; fi
env WAI_ID=9104 WAI_LOCAL_TEST=1 WAI_IMG_DIR="$BASE/open/img" bash "$L" down >/dev/null 2>&1; rm -rf "/run/wai-9104"

# 5/6. failing findmnt or losetup: nothing deleted, step fails
for tool in findmnt losetup; do
  id=$([[ $tool == findmnt ]] && echo 9105 || echo 9106)
  lt "$id" storage-up >/dev/null || { bad "$tool setup"; continue; }
  for m in data db scratch; do umount "/run/wai-$id/mnt/$m"; done
  SHIM=$(mktemp -d); printf '#!/bin/sh\nexit 2\n' >"$SHIM/$tool"; chmod +x "$SHIM/$tool"
  if SHIM=$SHIM lt "$id" down >/dev/null 2>&1; then bad "$tool failure ignored"
  elif [[ -d /run/wai-$id && -d $BASE/img$id ]]; then ok "$tool failure: cleanup refused, nothing deleted"
  else bad "$tool failure deleted data"; fi
  rm -rf "$SHIM"; SHIM= lt "$id" down >/dev/null 2>&1
done

# 7. busy mount: kept and failing; succeeds after release
lt 9101 storage-up >/dev/null
(exec 3>/run/wai-9101/mnt/scratch/t/tmp/hold; sleep 3) & sleep 0.5
if lt 9101 down >/dev/null 2>&1; then bad "busy mount ignored"
elif [[ -f /run/wai-9101/.wai-owner && -f $BASE/img9101/scratch.img ]]; then ok "busy mount: run directory and loop images kept, step failed"
else bad "busy mount deleted data"; fi
wait
if lt 9101 down >/dev/null && [[ ! -e /run/wai-9101 ]]; then ok "retry after release cleans up"; else bad "retry"; fi

# 8. per-identity scratch trees exist with 0700 and the signal directory is root-only
lt 9101 storage-up >/dev/null
modes=$(stat -c '%a %U' /run/wai-9101/mnt/scratch/{t,e,w} /run/wai-9101/mnt/scratch/t/out/lifecycle /run/wai-9101/signals | paste -sd ' ')
if [[ $modes == '700 nobody 700 nobody 700 nobody 700 nobody 755 root' ]]; then ok "scoped scratch trees 0700 per identity, root-only signal directory"
else bad "scratch modes: $modes"; fi
lt 9101 down >/dev/null

echo "limits.behavior: $pass passed, $fail failed"
((fail == 0))
