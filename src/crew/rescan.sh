#!/usr/bin/env bash
# Rescan the target with the SonarQube scanner and WAIT for SonarCloud's Compute
# Engine to finish, so the caller can re-pull accurate findings. The CE task id is
# read from the scanner's own stdout (newer scanners do not write report-task.txt).
# Fails (non-zero) if the scanner never produced a task, so callers never parse stale state.
set -uo pipefail
cd "$(dirname "$0")/../.."
[[ -s .sonar.token ]] || { echo "rescan: .sonar.token missing or empty" >&2; exit 2; }
[[ -d targets/nodegoat ]] || { echo "rescan: targets/nodegoat missing" >&2; exit 2; }
TOKEN="$(cat .sonar.token)"
ORG="${NW_SONAR_ORG:-5h1vm}"; PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
OUT="$(timeout 320 docker run --rm -e SONAR_TOKEN="$TOKEN" -e SONAR_HOST_URL="https://sonarcloud.io" \
  -v "$(realpath targets/nodegoat)":/usr/src sonarsource/sonar-scanner-cli \
  -Dsonar.organization="$ORG" -Dsonar.projectKey="$PKEY" -Dsonar.sources=app \
  -Dsonar.exclusions="**/node_modules/**,**/test/**,**/*.min.js" 2>&1)"; rc=$?
CE="$(printf '%s' "$OUT" | grep -oE 'ce/task\?id=[A-Za-z0-9_-]+' | head -1 | sed 's/.*id=//')"
if [[ -z "$CE" ]]; then
  echo "rescan: scanner produced no CE task (exit $rc)" >&2
  printf '%s\n' "$OUT" | tail -3 >&2
  exit 1
fi
for i in $(seq 1 30); do
  st="$(curl -s --connect-timeout 10 --max-time 30 -u "$TOKEN:" "https://sonarcloud.io/api/ce/task?id=$CE" | python3 -I -c 'import json,sys;print(json.load(sys.stdin).get("task",{}).get("status","?"))' 2>/dev/null)"
  [[ "$st" == "SUCCESS" ]] && { echo "ce:SUCCESS id=$CE"; exit 0; }
  [[ "$st" == "FAILED" || "$st" == "CANCELED" ]] && { echo "ce:$st id=$CE" >&2; exit 1; }
  sleep 4
done
echo "ce:TIMEOUT id=$CE" >&2; exit 1
