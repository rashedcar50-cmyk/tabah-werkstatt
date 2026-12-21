#!/usr/bin/env bash
# P1-8 staging harness phases, called one by one from .github/workflows/wai-staging.yml with their own timeouts.
# Runs as the runner user; privileged parts go through sudo to limits.sh / stack.sh only. After `limits`, the exact
# commit is copied read-only onto the capped data filesystem and every later phase runs from that copy, so the
# unprivileged test user never depends on the runner user's home directory.
set -euo pipefail
shopt -s inherit_errexit
H=$(dirname "$(readlink -f "$0")")
CHECKOUT=$(readlink -f "$H/../../..")
ID=${GITHUB_RUN_ID:?}
RUN=/run/wai-$ID
DATA=$RUN/mnt/data
SCR=$RUN/mnt/scratch
COPY=$DATA/repo
SH=$COPY/tests/wai/staging
NODE_BIN=$(dirname "$(command -v node)")
[[ $(node -p 'process.versions.node.split(".")[0]') == 22 ]] || { echo "Node 22 required"; exit 1; }
root() {
  sudo RUNNER_TEMP="$RUNNER_TEMP" WAI_ID="$ID" WAI_REPO="$COPY" WAI_NODE_BIN="$NODE_BIN" \
    WAI_VERIFIED="$RUNNER_TEMP/wai-verified.json" "$@"
}
die() { echo "RUN FAILED: $*" >&2; exit 1; }

case ${1:-} in
  static)
    # Harness unit/behavioral tests, unchanged baseline (incl. invoice/e-invoice/cash regressions), secret scan.
    node --test "$H/manifests.test.mjs" "$H/guard.test.mjs" "$H/scripts.test.mjs"
    sudo bash "$H/limits.behavior.sh"
    node "$CHECKOUT/tests/run.js" >"$RUNNER_TEMP/baseline.log" 2>&1 || { tail -20 "$RUNNER_TEMP/baseline.log"; die "baseline"; }
    echo "baseline: $(grep -c '^OK' "$RUNNER_TEMP/baseline.log") OK lines, $(tail -1 "$RUNNER_TEMP/baseline.log")"
    base=${WAI_BASE:?}
    git -C "$CHECKOUT" cat-file -e "$base^{commit}" || die "base commit not fetched"
    hits=$(git -C "$CHECKOUT" diff "$base" HEAD -U0 | grep '^+' | grep -v '^+++' |
      grep -cE -- '-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|xox[abpr]-|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.' || true)
    [[ $hits == 0 ]] || die "secret-like strings added in the PR diff: $hits"
    echo "secret scan: 0 matches in added lines (private keys, sk-, AKIA, GitHub/Slack tokens, JWTs)"
    ;;
  verify)
    # Metadata only (manifests and config blobs, each response capped at 1 MiB / 256 KiB).
    node "$H/manifests.mjs" "$H/pins.json" "$RUNNER_TEMP/wai-verified.json"
    ;;
  limits)
    root bash "$H/limits.sh" storage-up
    root bash "$H/limits.sh" slice-up
    root bash "$H/limits.sh" daemon-up
    root bash "$H/limits.sh" selftest
    [[ $(git -C "$CHECKOUT" rev-parse HEAD) == "${WAI_HEAD:?}" ]] || die "checkout is not the labelled head"
    sudo install -d -m 0755 "$COPY"
    git -C "$CHECKOUT" archive "$WAI_HEAD" | sudo tar -x --no-same-owner -C "$COPY"
    sudo chmod -R u=rwX,go=rX "$COPY"
    echo "exact commit $WAI_HEAD copied read-only (root-owned) to $COPY"
    ;;
  tools)
    # Integrity-locked tools, lifecycle scripts disabled, acquired by the sandboxed test (npm) and Edge (Deno cache)
    # identities inside the slice; caches and temp on the capped scratch filesystem. Host network (acquisition only).
    sudo install -m 0644 -o "wai${ID}t" "$SH/tools/package.json" "$SH/tools/package-lock.json" "$DATA/tools/"
    sudo install -m 0644 -o "wai${ID}e" "$SH/tools/edge.lock" "$SCR/e/edge.lock"
    root bash "$SH/stack.sh" acquire-t npm ci --prefix "$DATA/tools" --ignore-scripts --no-audit --no-fund
    root bash "$SH/stack.sh" acquire-e "$DATA/tools/node_modules/@deno/linux-x64-glibc/deno" cache --node-modules-dir=none \
      --lock="$SCR/e/edge.lock" --frozen "$COPY/supabase/functions/werkstatt-ai/index.ts"
    echo "tools: $("$DATA/tools/node_modules/@deno/linux-x64-glibc/deno" --version | head -1), playwright-core 1.66.1, postgres 3.4.7 (npm ci, integrity-locked, no lifecycle scripts); Deno cache frozen to edge.lock"
    ;;
  acquire)
    root bash "$SH/limits.sh" selftest
    root bash "$SH/stack.sh" pull
    ;;
  up)
    root bash "$SH/stack.sh" up
    root bash "$SH/stack.sh" inspect
    root bash "$SH/limits.sh" cgroups
    ;;
  suite)
    root bash "$SH/stack.sh" run-t "$NODE_BIN/node" "$SH/suite.mjs" main
    ;;
  pwa)
    chrome=$(command -v google-chrome || true)
    [[ -x $chrome ]] || die "google-chrome not found"
    root bash "$SH/stack.sh" run-t env WAI_CHROME="$chrome" "$NODE_BIN/node" "$SH/pwa.behavior.cjs"
    root bash "$SH/stack.sh" run-t env WAI_CHROME="$chrome" "$NODE_BIN/node" "$SH/pwa.cjs"
    ;;
  lifecycle)
    # Deterministic worker kill. The suite writes ready/recovered in its own tree; root only READS those (no symlink
    # following) and writes killed/restarted into the root-owned signal directory. Log on the capped filesystem.
    U=$SCR/t/out/lifecycle S=$RUN/signals log=$DATA/logs/lifecycle.log
    root bash "$SH/stack.sh" run-t "$NODE_BIN/node" "$SH/suite.mjs" lifecycle 2>&1 | sudo tee "$log" >/dev/null &
    sp=$!
    marker() { [[ -n $(sudo find -P "$U" -maxdepth 1 -name "$1" -type f -print -quit) ]]; }
    for _ in $(seq 1 600); do marker ready && break; sleep 0.02; done
    if ! marker ready; then wait "$sp" || true; sudo cat "$log"; die "suite never reported a blocked worker"; fi
    mp=$(systemctl show -p MainPID --value "wai$ID-edge")
    [[ $mp =~ ^[1-9][0-9]*$ ]] || die "edge main pid unknown"
    sudo systemctl kill -s KILL "wai$ID-edge"
    for _ in $(seq 1 100); do [[ -e /proc/$mp ]] || break; sleep 0.02; done
    [[ ! -e /proc/$mp ]] || die "edge worker $mp still alive after SIGKILL"
    sudo install -m 0644 /dev/null "$S/killed"
    echo "edge worker $mp killed with SIGKILL while blocked in settle()"
    for _ in $(seq 1 1000); do marker recovered && break; sleep 0.02; done
    if marker recovered; then
      root bash "$SH/stack.sh" restart-edge
      root bash "$SH/limits.sh" cgroups
      sudo install -m 0644 /dev/null "$S/restarted"
    fi
    rc=0; wait "$sp" || rc=$?
    sudo cat "$log"
    sudo grep -q 'suite lifecycle: 2 passed, 0 failed' "$log" || die "lifecycle suite failed"
    ((rc == 0)) || die "lifecycle suite failed"
    ;;
  down)
    # Called from the checkout so it works even when the copy was never made.
    root bash "$H/limits.sh" down
    ;;
  *) die "usage: run.sh static|verify|limits|tools|acquire|up|suite|pwa|lifecycle|down" ;;
esac
