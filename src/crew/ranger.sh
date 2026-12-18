#!/usr/bin/env bash
# Ranger: pull the target's open security findings from SonarCloud -> findings.jsonl
# Contract line: {id,kind,rule,severity,type,file,line,message}
set -uo pipefail
cd "$(dirname "$0")/../.."
TOKEN="$(cat .sonar.token)"
ORG="${NW_SONAR_ORG:-5h1vm}"
PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
OUT_DIR="${NW_CREW_DIR:-.omega/crew}"; mkdir -p "$OUT_DIR"
OUT="$OUT_DIR/findings.jsonl"
api="https://sonarcloud.io/api"
emit_issues='import json,sys
d=json.load(sys.stdin)
for i in d.get("issues",[]):
    print(json.dumps({"id":i["key"],"kind":"issue","rule":i.get("rule"),"severity":i.get("severity"),"type":i.get("type"),"file":i.get("component","").split(":")[-1],"line":i.get("line"),"message":i.get("message")}))'
emit_hot='import json,sys
d=json.load(sys.stdin)
for h in d.get("hotspots",[]):
    print(json.dumps({"id":h["key"],"kind":"hotspot","rule":h.get("ruleKey"),"severity":h.get("vulnerabilityProbability"),"type":"SECURITY_HOTSPOT","file":h.get("component","").split(":")[-1],"line":h.get("line"),"message":h.get("message")}))'
for attempt in 1 2 3 4 5 6; do
  : > "$OUT"
  curl -s -u "$TOKEN:" "$api/issues/search?componentKeys=$PKEY&organization=$ORG&types=VULNERABILITY,BUG&statuses=OPEN,CONFIRMED,REOPENED&ps=200" | python3 -I -c "$emit_issues" >> "$OUT" 2>/dev/null
  curl -s -u "$TOKEN:" "$api/hotspots/search?projectKey=$PKEY&ps=200" | python3 -I -c "$emit_hot" >> "$OUT" 2>/dev/null
  n=$(wc -l < "$OUT")
  if [[ "$n" -gt 0 ]]; then break; fi
  echo "(analysis still processing, retry $attempt...)"; sleep 6
done
echo "findings written: $(wc -l < "$OUT") -> $OUT"
