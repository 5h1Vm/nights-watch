#!/usr/bin/env bash
# Ranger: pull the target's open security findings from SonarCloud -> findings.jsonl
# Contract line: {id,kind,rule,severity,type,file,line,message}
# Fails CLOSED: if SonarCloud cannot be reached (or returns invalid JSON), the Ranger
# exits non-zero and leaves the previous findings.jsonl untouched, so a fetch failure is
# never mistaken for "no findings / all clear". A valid empty result IS published.
set -uo pipefail
cd "$(dirname "$0")/../.."
[[ -s .sonar.token ]] || { echo "ranger: .sonar.token missing or empty" >&2; exit 2; }
TOKEN="$(cat .sonar.token)"
ORG="${NW_SONAR_ORG:-5h1vm}"
PKEY="${NW_SONAR_PROJECT:-5h1vm_nodegoat}"
OUT_DIR="${NW_CREW_DIR:-.omega/crew}"; mkdir -p "$OUT_DIR"
OUT="$OUT_DIR/findings.jsonl"
api="https://sonarcloud.io/api"
CURL=(curl -s --connect-timeout 10 --max-time 30 -u "$TOKEN:")
emit_issues='import json,sys
d=json.load(sys.stdin)
for i in d.get("issues",[]):
    print(json.dumps({"id":i["key"],"kind":"issue","rule":i.get("rule"),"severity":i.get("severity"),"type":i.get("type"),"file":i.get("component","").split(":")[-1],"line":i.get("line"),"message":i.get("message")}))'
emit_hot='import json,sys
d=json.load(sys.stdin)
for h in d.get("hotspots",[]):
    print(json.dumps({"id":h["key"],"kind":"hotspot","rule":h.get("ruleKey"),"severity":h.get("vulnerabilityProbability"),"type":"SECURITY_HOTSPOT","file":h.get("component","").split(":")[-1],"line":h.get("line"),"message":h.get("message")}))'
valid_json() { python3 -I -c 'import json,sys;json.load(sys.stdin)' >/dev/null 2>&1; }
for attempt in 1 2 3 4 5 6; do
  iss="$("${CURL[@]}" "$api/issues/search?componentKeys=$PKEY&organization=$ORG&types=VULNERABILITY,BUG,CODE_SMELL&statuses=OPEN,CONFIRMED,REOPENED&ps=200")"
  hot="$("${CURL[@]}" "$api/hotspots/search?projectKey=$PKEY&ps=200")"
  if ! printf '%s' "$iss" | valid_json || ! printf '%s' "$hot" | valid_json; then
    echo "ranger: SonarCloud fetch failed or returned invalid JSON (attempt $attempt)" >&2
    sleep 6; continue
  fi
  TMP="$(mktemp "$OUT_DIR/.findings.XXXXXX")"
  : > "$TMP"
  printf '%s' "$iss" | python3 -I -c "$emit_issues" >> "$TMP"
  printf '%s' "$hot" | python3 -I -c "$emit_hot" >> "$TMP"
  mv -f "$TMP" "$OUT"
  echo "findings written: $(wc -l < "$OUT") -> $OUT"
  exit 0
done
echo "ranger: could not reach SonarCloud after retries; left $OUT unchanged (NOT declaring all-clear)" >&2
exit 2
