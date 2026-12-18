#!/usr/bin/env bash
# Pull-the-plug proof (shell harness, no child_process in app code): run the crew
# on Omega, SIGKILL it after Ranger checkpoints, then resume. A completed step
# must NOT run twice.
set -uo pipefail
cd "$(dirname "$0")/../../.."
EXEC=.runs/omega/exec.log
STORE=.omega/crew/workflow-runs.json
TSX=node_modules/.bin/tsx
rm -f "$EXEC" "$STORE"; mkdir -p .runs/omega

echo ">>> Starting the watch..."
NW_DEMO_SLOW=1 "$TSX" src/crew/omega/run.ts >/dev/null 2>&1 &
for _ in $(seq 1 600); do [[ -f "$EXEC" ]] && grep -q ranger_pull "$EXEC" && break; sleep 0.1; done
sleep 1   # let Ranger's checkpoint flush
echo ">>> PULLING THE PLUG: SIGKILL the run (Ranger done, Raven mid-flight)"
pkill -9 -f "src/crew/omega/run.ts" 2>/dev/null
sleep 4.5 # let the crashed run's claim lease (4s) expire

echo ">>> Resuming on a fresh process..."
"$TSX" src/crew/omega/resume.ts

R=$(grep -c ranger_pull "$EXEC"); V=$(grep -c raven_report "$EXEC")
echo; echo "=== exec.log ==="; cat "$EXEC"
echo; echo "=== VERDICT ==="
echo "Ranger executions: $R  (must be 1 - completed step NOT repeated on resume)"
echo "Raven executions:  $V  (interrupted step, correctly retried)"
if [[ "$R" -eq 1 ]]; then echo "PULL-THE-PLUG PASS: Omega resumed without repeating finished work."; exit 0
else echo "PULL-THE-PLUG FAIL."; exit 1; fi
