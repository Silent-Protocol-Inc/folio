#!/usr/bin/env bash
# Press budget gate: every button press and link must show its result or a progress state within
# 500 ms (paint within 200 ms). Starts the built server on a throwaway SQLite database with the AI
# provider and mail switched off, signs in a synthetic account, and presses every page listed in
# press-budget.config.json. A FAIL row exits non-zero, so CI blocks the change.
#
#   npm run build && bash scripts/press-gate.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ -z "${PRESS_CHROMIUM_PATH:-}" ] && [ -x /usr/bin/chromium ] && export PRESS_CHROMIUM_PATH=/usr/bin/chromium
PORT=${PRESS_PORT:-4795}
TMP=$(mktemp -d)
APP=""
cleanup() { [ -n "$APP" ] && kill "$APP" 2>/dev/null || true; rm -rf "$TMP"; }
trap cleanup EXIT

export FOLIO_DB_PATH="$TMP/folio.sqlite"
PASS=$(node scripts/account.mjs press@example.com | sed -n 's/.*shown once): //p')
FOLIO_ORIGIN="http://localhost:$PORT" PORT="$PORT" FOLIO_HOST=127.0.0.1 SMTP_HOST= FOLIO_CODEX_RUN=/bin/false \
  node scripts/serve.mjs > "$TMP/server.log" 2>&1 &
APP=$!
for _ in $(seq 30); do curl -s -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done
node scripts/press-login.mjs "http://localhost:$PORT" press@example.com "$PASS" "$TMP/state.json"
PRESS_BASE_URL="http://localhost:$PORT" PRESS_STATE_DIR="$TMP" PRESS_STREAM=1 node scripts/press-budget.mjs "${PRESS_CONFIG:-press-budget.config.json}"
echo "press-gate: passed"
