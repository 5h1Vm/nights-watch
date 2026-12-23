#!/usr/bin/env bash
# Fresh, blind night run. The dashboard starts it, or run it by hand: npm run night -- [hours]
# NodeGoat is the default. NW_TARGET, NW_SONAR_ORG and NW_SONAR_PROJECT in .env point it at another project.
set -euo pipefail
cd "$(dirname "$0")/../.."
HOURS="${1:-6}"
if [[ -f .env ]]; then set -a; . ./.env; set +a; fi
export NW_TARGET="${NW_TARGET:-targets/nodegoat}" NW_SONAR_ORG="${NW_SONAR_ORG:-5h1vm}" NW_SONAR_PROJECT="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
if kill -0 "$(cat runs/nightshift.lock 2>/dev/null)" 2>/dev/null; then echo "A run is already going."; exit 1; fi
tmux kill-session -t =nw 2>/dev/null || true
STAMP=$(date +%Y%m%d-%H%M%S); PREV=".omega/crew/_prev-$STAMP"
mkdir -p "$PREV"
T="$NW_TARGET"
[[ "$(git -C "$T" rev-parse --show-toplevel 2>/dev/null)" = "$(realpath "$T" 2>/dev/null)" ]] || { echo "$T is not a git repository of its own."; exit 1; }
# NodeGoat goes back to its original commit, whatever the last night left behind. The old state is kept.
# Any other project starts from its last commit, and only when nothing is unsaved.
if [[ "$(basename "$T")" = nodegoat ]]; then BASE="${NW_BASE:-c5cb68a}"; else BASE="${NW_BASE:-HEAD}"; [[ -z "$(git -C "$T" status --porcelain)" ]] || { echo "$T has changes that are not committed. Commit them first."; exit 1; }; fi
git -C "$T" diff "$BASE" > "$PREV/nodegoat.diff"
[[ "$(basename "$T")" = nodegoat ]] && for f in test/app coverage sonar-project.properties artifacts/cert/server.key; do [[ -e "$T/$f" ]] && mkdir -p "$PREV/target/$(dirname $f)" && mv "$T/$f" "$PREV/target/$f"; done
git -C "$T" reset -q --hard "$BASE"
# nightshift-runs.json holds Omega's checkpoints: left behind, old steps resume and Tirion is skipped.
for f in .omega/crew/{nightwork.jsonl,ledger.json,current-file.json,night-report.md,tirion-live.log,prompts.jsonl,proof-round.json,fixes,start-count,before-forge.json,stray,ravens-letter.md,app-tests.json} .omega/crew/nightshift-runs.json*; do [[ -e "$f" ]] && mv "$f" "$PREV/"; done
# Blind means no notes from earlier nights either.
for m in ~/.tirion/workspaces/"$(basename "$T")"-*/state/{memory,MEMORY.md}; do [[ -e "$m" ]] && mv "$m" "$PREV/"; done
[[ -e runs/nightshift-state.json ]] && mv runs/nightshift-state.json "$PREV/"
rm -f runs/nightshift.lock
open_now() { curl -s -m 15 "https://sonarcloud.io/api/issues/search?componentKeys=$NW_SONAR_PROJECT&organization=$NW_SONAR_ORG&types=VULNERABILITY,BUG,CODE_SMELL&statuses=OPEN,CONFIRMED,REOPENED&ps=1" | grep -o '"total":[0-9]*' | head -1 | cut -d: -f2; }
echo "rescanning the original code"
bash src/crew/rescan.sh
# The starting count is whatever SonarCloud settles on: eight equal answers in a row, about 30 seconds.
START=""; SAME=0
for _ in $(seq 40); do
  N="$(open_now || true)"
  if [[ -n "$N" ]] && [[ "$N" = "$START" ]]; then SAME=$((SAME + 1)); else START="$N"; SAME=1; fi
  [[ -n "$N" ]] && [[ "$SAME" -ge 8 ]] && break; sleep 4
done
[[ "$SAME" -ge 8 ]] && [[ "${START:-0}" -gt 0 ]] || { echo "SonarCloud gave no steady issue count. Not starting."; exit 1; }
echo "$START" > .omega/crew/start-count
rm -f runs/crew.log
tmux new-session -d -s nw "bash -lc 'set -o pipefail; [ -f .env ] && { set -a; . ./.env; set +a; }; export NW_TARGET=$NW_TARGET NW_SONAR_ORG=$NW_SONAR_ORG NW_SONAR_PROJECT=$NW_SONAR_PROJECT; until NW_WATCH_HOURS=$HOURS npx --no-install tsx src/crew/omega/nightshift.ts 2>&1 | tee runs/crew.log; do bash docs/demo/clear-forge.sh; sleep 10; done; exec sleep infinity'"
# Wait until the crew is really up, so the page never shows a false stop.
for _ in $(seq 60); do kill -0 "$(cat runs/nightshift.lock 2>/dev/null)" 2>/dev/null && break; sleep 0.5; done
kill -0 "$(cat runs/nightshift.lock 2>/dev/null)" 2>/dev/null || { tmux kill-session -t =nw; echo "The crew did not start. $(grep -m1 -E '^[A-Za-z]*Error' runs/crew.log || true)"; exit 1; }
# Pictures of the page, only when NW_SHOTS names a folder for them.
if [[ -n "${NW_SHOTS:-}" ]]; then
  pgrep -f "shots.mjs .*--film" >/dev/null || tmux new-window -d -t =nw: "sleep 5; node docs/demo/shots.mjs '$NW_SHOTS/$STAMP' 2>&1 | tee runs/shots.log"
fi
echo "The watch has begun."
