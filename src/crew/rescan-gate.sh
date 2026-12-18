#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/../.."
TOKEN="$(cat .sonar.token)"
ORG="${NW_SONAR_ORG:-5h1vm}"; PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
RULE="${1:-javascript:S1523}"
timeout 300 docker run --rm -e SONAR_TOKEN="$TOKEN" -e SONAR_HOST_URL="https://sonarcloud.io" \
  -v "$(realpath targets/nodegoat)":/usr/src sonarsource/sonar-scanner-cli \
  -Dsonar.organization="$ORG" -Dsonar.projectKey="$PKEY" -Dsonar.sources=app \
  -Dsonar.exclusions="**/node_modules/**,**/test/**,**/*.min.js" >/dev/null 2>&1
for i in $(seq 1 8); do
  n=$(curl -s -u "$TOKEN:" "https://sonarcloud.io/api/issues/search?componentKeys=$PKEY&organization=$ORG&rules=$RULE&statuses=OPEN,CONFIRMED,REOPENED&ps=1" | python3 -I -c 'import json,sys;print(json.load(sys.stdin).get("total",0))' 2>/dev/null)
  if [[ "$n" = "0" ]]; then echo "GATE-GREEN:$RULE=0"; exit 0; fi
  sleep 8
done
echo "GATE-RED:$RULE=$n"; exit 1
