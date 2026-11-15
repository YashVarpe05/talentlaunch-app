#!/usr/bin/env bash
# Regression loop: one production e2e build, then N rounds of the full unit/contract suite and the
# full Playwright suite with no retries. Stops at the first failing round so the root cause can be
# fixed instead of re-rolled. Run it on the Node version in .nvmrc (the one CI uses).
# Usage: scripts/regression-loop.sh [rounds] [logdir]
set -uo pipefail

rounds="${1:-10}"
cd "$(git rev-parse --show-toplevel)" || exit 2
logs="${2:-test-results/regression}"
mkdir -p "$logs"
summary="$logs/summary.txt"
: > "$summary"
log() { echo "$(date '+%H:%M:%S') $*" | tee -a "$summary"; }

log "commit $(git rev-parse --short HEAD) on $(git branch --show-current) node $(node -v) load=$(cut -d" " -f1 /proc/loadavg)"
rm -rf .next-playwright
start=$(date +%s)
PLAYWRIGHT_TEST=true PLAYWRIGHT_SERVER_MODE=prod npm run build > "$logs/build.log" 2>&1
build=$?
log "build exit=$build ($(( $(date +%s) - start ))s)"
[ "$build" -eq 0 ] || { log "STOP: build failed"; exit 1; }

# The e2e server runs through a wrapper that records how it exits (137 means it was killed), so a
# server death is not mistaken for a test failure.
server_log="$(cd "$logs" && pwd)/server-exits.log"
: > "$server_log"
port="${PLAYWRIGHT_PORT:-3100}"
export PLAYWRIGHT_SERVER_COMMAND="bash -c 'npx next start -p $port; code=\$?; echo \"\$(date +%H:%M:%S) next start exited code=\$code\" >> \"$server_log\"; exit \$code'"

passed=0
for round in $(seq 1 "$rounds"); do
  t=$(date +%s)
  npm test > "$logs/round-$round-unit.log" 2>&1; unit=$?
  t_unit=$(( $(date +%s) - t ))
  t=$(date +%s)
  PLAYWRIGHT_TEST=true PLAYWRIGHT_SERVER_MODE=prod PLAYWRIGHT_PORT="$port" npx playwright test > "$logs/round-$round-e2e.log" 2>&1; e2e=$?
  t_e2e=$(( $(date +%s) - t ))
  e2e_line=$(grep -E "^\s+[0-9]+ (passed|failed|flaky)" "$logs/round-$round-e2e.log" | tr -s ' ' | tr '\n' ' ')
  log "round $round: unit=$unit (${t_unit}s) e2e=$e2e (${t_e2e}s) load=$(cut -d" " -f1 /proc/loadavg) $e2e_line"
  if [ "$unit" -ne 0 ] || [ "$e2e" -ne 0 ]; then
    log "STOP: round $round failed after $passed passing round(s)"
    exit 1
  fi
  passed=$((passed + 1))
done
log "RESULT: $passed/$rounds rounds passed"
