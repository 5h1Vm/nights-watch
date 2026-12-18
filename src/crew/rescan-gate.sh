#!/usr/bin/env bash
# Rescan the target and wait until the given rule has zero open issues (GATE-GREEN)
# or report GATE-RED. Fails fast if the scanner itself errors.
set -uo pipefail
cd "$(dirname "$0")/../.."
[[ -s .sonar.token ]] || { echo "rescan-gate: .sonar.token missing or empty" >&2; exit 2; }
[[ -d targets/nodegoat ]] || { echo "rescan-gate: targets/nodegoat missing" >&2; exit 2; }
TOKEN="$(cat .sonar.token)"
ORG="${NW_SONAR_ORG:-5h1vm}"; PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
RULE="${1:-javascript:S1523}"
RULE_ENC="$(python3 -I -c 'import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))' "$RULE")"
timeout 300 docker run --rm -e SONAR_TOKEN="$TOKEN" -e SONAR_HOST_URL="https://sonarcloud.io" \
  -v "$(realpath targets/nodegoat)":/usr/src sonarsource/sonar-scanner-cli \
  -Dsonar.organization="$ORG" -Dsonar.projectKey="$PKEY" -Dsonar.sources=app \
  -Dsonar.exclusions="**/node_modules/**,**/test/**,**/*.min.js" >/dev/null 2>&1 || { echo "GATE-ERR: scanner failed" >&2; exit 2; }
n=""
for i in $(seq 1 20); do
  n=$(curl -s --connect-timeout 10 --max-time 30 -u "$TOKEN:" "https://sonarcloud.io/api/issues/search?componentKeys=$PKEY&organization=$ORG&rules=$RULE_ENC&statuses=OPEN,CONFIRMED,REOPENED&ps=1" | python3 -I -c 'import json,sys;print(json.load(sys.stdin).get("total",0))' 2>/dev/null)
  [[ "$n" = "0" ]] && { echo "GATE-GREEN:$RULE=0"; exit 0; }
  sleep 8
done
echo "GATE-RED:$RULE=${n:-?}"; exit 1
