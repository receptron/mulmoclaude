#!/usr/bin/env bash
# Runs e2e-live specs one after another in one CI job. Each spec gets its own
# empty HOME (workspace, browser key, ~/.mulmoclaude, ~/.cache) and its own dev
# server. Files under the checkout (build output, server/system/logs) are shared.
#
# Usage: scripts/ci/e2e-live-run-specs.sh <spec> [<spec> ...]   (names without .spec.ts)
set -uo pipefail

readonly VITE_URL="http://localhost:5173"
readonly VITE_PORT=5173
readonly SERVER_PORT=3001
readonly READY_TIMEOUT_S=180
readonly READY_POLL_INTERVAL_S=2
readonly READY_REQUEST_TIMEOUT_S=5
readonly PORT_FREE_POLLS=30
readonly STOP_GRACE_S=2
readonly LOG_TAIL_LINES=200

# Browsers were installed under the runner's real HOME; keep finding them there.
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
readonly REAL_HOME="$HOME"
readonly HOMES_ROOT="${RUNNER_TEMP:-$(mktemp -d)}/e2e-live-home"
readonly LOG_DIR="${E2E_LIVE_SERVER_LOG_DIR:-dev-server-logs}"
mkdir -p "$LOG_DIR"

port_is_free() {
  ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

wait_for_ports_free() {
  for _ in $(seq 1 "$PORT_FREE_POLLS"); do
    if port_is_free "$VITE_PORT" && port_is_free "$SERVER_PORT"; then return 0; fi
    sleep 1
  done
  echo "::error::ports $VITE_PORT / $SERVER_PORT still busy after the previous dev server stopped"
  return 1
}

fresh_home() {
  local home="$HOMES_ROOT/$1"
  mkdir -p "$home/mulmoclaude"
  # The runner's git identity / safe.directory, which the server's git calls saw when each spec had a job.
  if [ -f "$REAL_HOME/.gitconfig" ]; then cp "$REAL_HOME/.gitconfig" "$home/.gitconfig"; fi
  echo "$home"
}

# setsid puts yarn and everything it spawns in one process group, so stop_server can end all of it.
start_server() {
  local home=$1 log=$2
  # PORT is explicit so a port still held by the previous server fails loudly instead of hopping.
  HOME="$home" PORT="$SERVER_PORT" setsid yarn dev > "$log" 2>&1 &
  echo $!
}

# --max-time: a server that accepts the connection but never answers must not hold the rest of the group.
wait_for_vite() {
  local started=$SECONDS
  while [ $((SECONDS - started)) -lt "$READY_TIMEOUT_S" ]; do
    if curl -fsS --max-time "$READY_REQUEST_TIMEOUT_S" "$VITE_URL" > /dev/null 2>&1; then
      echo "Vite ready after $((SECONDS - started))s"
      return 0
    fi
    sleep "$READY_POLL_INTERVAL_S"
  done
  echo "::error::Vite did not come up in ${READY_TIMEOUT_S}s"
  return 1
}

stop_server() {
  local group=$1
  kill -TERM -- "-$group" 2>/dev/null || true
  sleep "$STOP_GRACE_S"
  kill -KILL -- "-$group" 2>/dev/null || true
  wait_for_ports_free
}

run_spec() {
  local spec=$1 home log server status
  home=$(fresh_home "$spec")
  log="$LOG_DIR/$spec.log"
  wait_for_ports_free || return 1
  server=$(start_server "$home" "$log")
  if wait_for_vite; then
    HOME="$home" E2E_LIVE_REPORT_SUBDIR="$spec" \
      npx playwright test --config e2e-live/playwright.config.ts --project=chromium "$spec.spec.ts"
    status=$?
  else
    tail -n "$LOG_TAIL_LINES" "$log"
    status=1
  fi
  stop_server "$server" || status=1
  return "$status"
}

main() {
  if [ "$#" -eq 0 ]; then
    echo "::error::no specs given"
    exit 2
  fi
  local failed=()
  for spec in "$@"; do
    echo "::group::$spec.spec.ts"
    run_spec "$spec" || failed+=("$spec")
    echo "::endgroup::"
  done
  if [ "${#failed[@]}" -gt 0 ]; then
    echo "::error::failed specs: ${failed[*]}"
    exit 1
  fi
  echo "all specs passed: $*"
}

main "$@"
