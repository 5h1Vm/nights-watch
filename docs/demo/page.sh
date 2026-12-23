#!/usr/bin/env bash
# The dashboard: npm run dashboard, then open http://127.0.0.1:8790
# Replay the last run: http://127.0.0.1:8790/?speed=360     Close it: npm run dashboard:stop
set -euo pipefail
cd "$(dirname "$0")/../.."
tmux kill-session -t =watchpage 2>/dev/null || true
if [[ "${1:-}" = stop ]]; then echo "The dashboard is closed. A running crew keeps working."; exit 0; fi
if [[ -f .env ]]; then set -a; . ./.env; set +a; fi
PORT="${NW_PORT:-8790}"
# Say what is missing before a night starts, not in the middle of it.
for c in tmux python3 node docker tirion curl git; do command -v "$c" >/dev/null || echo "Missing: $c"; done
[[ -s .sonar.token ]] || echo "Missing: .sonar.token with your SonarQube Cloud token"
KEY="${OMEGA_MODEL_API_KEY:-}"; [[ "${#KEY}" -gt 10 ]] || echo "Missing: OMEGA_MODEL_API_KEY in .env"
[[ -d "${NW_TARGET:-targets/nodegoat}" ]] || echo "Missing: the project to fix, ${NW_TARGET:-targets/nodegoat}"
mkdir -p runs .omega/crew
tmux new-session -d -s watchpage "[ -f .env ] && { set -a; . ./.env; set +a; }; python3 docs/demo/watch.py 2>&1 | tee runs/watch.log"
for _ in $(seq 20); do curl -s -o /dev/null "http://127.0.0.1:$PORT/state" && { echo "Open http://127.0.0.1:$PORT"; exit 0; }; sleep 0.5; done
echo "The dashboard did not start. See runs/watch.log."; exit 1
