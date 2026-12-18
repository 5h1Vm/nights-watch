#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/../.."
TOKEN="$(cat .sonar.token)"; PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
curl -s -u "$TOKEN:" "https://sonarcloud.io/api/qualitygates/project_status?projectKey=$PKEY" \
 | python3 -I -c 'import json,sys;print(json.load(sys.stdin).get("projectStatus",{}).get("status","UNKNOWN"))' 2>/dev/null
