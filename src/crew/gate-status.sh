#!/usr/bin/env bash
# Print the target project's quality-gate status (OK/ERROR/NONE), or UNKNOWN if it
# cannot be read. Informational only, so it degrades to UNKNOWN rather than failing.
set -uo pipefail
cd "$(dirname "$0")/../.."
[[ -s .sonar.token ]] || { echo "UNKNOWN"; exit 0; }
TOKEN="$(cat .sonar.token)"; PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
curl -s --connect-timeout 10 --max-time 30 -u "$TOKEN:" "https://sonarcloud.io/api/qualitygates/project_status?projectKey=$PKEY" \
 | python3 -I -c 'import json,sys;print(json.load(sys.stdin).get("projectStatus",{}).get("status","UNKNOWN"))' 2>/dev/null || echo "UNKNOWN"
