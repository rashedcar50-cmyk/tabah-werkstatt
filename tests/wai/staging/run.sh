#!/usr/bin/env bash
# P1-8 staging harness phases, called one by one from .github/workflows/wai-staging.yml with their own timeouts.
# Runs as the runner user; privileged parts go through sudo to limits.sh / stack.sh only.
set -euo pipefail
shopt -s inherit_errexit
H=$(dirname "$(readlink -f "$0")")
REPO=$(readlink -f "$H/../../..")
ID=${GITHUB_RUN_ID:?}
RUN=/run/wai-$ID
TOOLS=$RUN/mnt/data/tools
SCR=$RUN/mnt/scratch
NODE_BIN=$(dirname "$(command -v node)")
[[ $(node -p 'process.versions.node.split(".")[0]') == 22 ]] || { echo "Node 22 required"; exit 1; }
root() { sudo RUNNER_TEMP="$RUNNER_TEMP" WAI_ID="$ID" WAI_REPO="$REPO" WAI_NODE_BIN="$NODE_BIN" WAI_VERIFIED="$RUNNER_TEMP/wai-verified.json" "$@"; }
die() { echo "RUN FAILED: $*" >&2; exit 1; }

case ${1:-} in
  static)
    # Harness unit tests, unchanged baseline (incl. invoice/e-invoice/cash regressions), secret scan of the PR diff.
    node --test "$H/manifests.test.mjs" "$H/guard.test.mjs"
    node "$REPO/tests/run.js" >"$RUNNER_TEMP/baseline.log" 2>&1 || { tail -20 "$RUNNER_TEMP/baseline.log"; die "baseline"; }
    echo "baseline: $(grep -c '^OK' "$RUNNER_TEMP/baseline.log") OK lines, $(tail -1 "$RUNNER_TEMP/baseline.log")"
    base=${WAI_BASE:?}
    git -C "$REPO" cat-file -e "$base^{commit}" || die "base commit not fetched"
    hits=$(git -C "$REPO" diff "$base" HEAD -U0 | grep '^+' | grep -v '^+++' |
      grep -cE -- '-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|xox[abpr]-|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.' || true)
    [[ $hits == 0 ]] || die "secret-like strings added in the PR diff: $hits"
    echo "secret scan: 0 matches in added lines (private keys, sk-, AKIA, GitHub/Slack tokens, JWTs)"
    ;;
  verify)
    node "$H/manifests.mjs" "$H/pins.json" "$RUNNER_TEMP/wai-verified.json"
    ;;
  limits)
    root bash "$H/limits.sh" storage-up
    root bash "$H/limits.sh" slice-up
    root bash "$H/limits.sh" daemon-up
    root bash "$H/limits.sh" selftest
    ;;
  tools)
    # Pinned tools onto the capped data filesystem (exec allowed), caches onto capped scratch. Network still on.
    echo '{"private":true}' >"$TOOLS/package.json"
    npm install --prefix "$TOOLS" --cache "$SCR/npm-cache" --no-audit --no-fund \
      deno@2.9.9 playwright-core@1.66.1 postgres@3.4.7 >/dev/null
    mkdir -p "$SCR/deno" "$SCR/home" "$SCR/tmp"
    DENO_DIR=$SCR/deno "$TOOLS/node_modules/.bin/deno" cache --node-modules-dir=none --no-lock \
      "$REPO/supabase/functions/werkstatt-ai/index.ts"
    echo "tools: $("$TOOLS/node_modules/.bin/deno" --version | head -1), playwright-core 1.66.1, postgres 3.4.7; deno cache filled"
    ;;
  acquire)
    root bash "$H/limits.sh" selftest
    root bash "$H/stack.sh" pull
    ;;
  up)
    root bash "$H/stack.sh" up
    root bash "$H/stack.sh" inspect
    ;;
  suite)
    root bash "$H/stack.sh" in-ns env TMPDIR="$SCR/tmp" node "$H/suite.mjs" main
    ;;
  pwa)
    chrome=$(command -v google-chrome || true)
    [[ -x $chrome ]] || die "google-chrome not found"
    root bash "$H/stack.sh" in-ns env TMPDIR="$SCR/tmp" WAI_CHROME="$chrome" node "$H/pwa.cjs"
    ;;
  lifecycle)
    # Kill the Edge worker while a request is in flight, then inspect and recover the ledger row.
    id=$(cat /proc/sys/kernel/random/uuid)
    body=$(printf '{"company_id":"wai-a","request_id":"%s","message":"Hilfe bitte","lang":"de"}' "$id")
    root bash "$H/stack.sh" in-ns curl -s -o /dev/null -m 10 -X POST -H "@$SCR/secrets/lifecycle.headers" \
      -H 'content-type: application/json' -H 'origin: http://localhost:54321' --data "$body" \
      http://127.0.0.1:54321/functions/v1/werkstatt-ai &
    sleep 0.05
    sudo systemctl kill -s KILL "wai-$ID-edge"
    wait || true
    systemctl is-active --quiet "wai-$ID-edge" && die "edge still running after kill"
    echo "edge worker killed with SIGKILL while request $id was in flight"
    root bash "$H/stack.sh" in-ns env TMPDIR="$SCR/tmp" node "$H/suite.mjs" lifecycle "$id"
    ;;
  down)
    root bash "$H/limits.sh" down
    ;;
  *) die "usage: run.sh static|verify|limits|tools|acquire|up|suite|pwa|lifecycle|down" ;;
esac
