#!/usr/bin/env bash
# Disposable, network-cut PoC sandbox. Runs an arbitrary PoC command against a
# target directory inside a throwaway container with NO network, hard resource
# caps, and the target mounted read-only. Emits an evidence JSON and prints its
# path on stdout. Exit code mirrors the PoC's (0 = PoC's own success convention).
#
# Usage: sandbox.sh <target_dir> <poc_command...>
set -uo pipefail
TARGET="${1:?target dir required}"; shift
POC="$*"
IMG="${NW_SANDBOX_IMAGE:-node:20-alpine}"
EVID_DIR="${NW_EVIDENCE_DIR:-.omega/evidence}"
mkdir -p "$EVID_DIR"
ts="$(date -u +%Y%m%dT%H%M%SZ)"
name="nw-poc-$$-$RANDOM"
abs_target="$(realpath "$TARGET")"

poc_mount=()
if [[ -n "${NW_POC_DIR:-}" ]]; then poc_mount=(-v "$(realpath "$NW_POC_DIR")":/poc:ro); fi
out="$(docker run --rm --name "$name" \
  --network none --memory 512m --cpus 1 --pids-limit 256 \
  --read-only --tmpfs /tmp \
  -v "$abs_target":/work:ro "${poc_mount[@]}" -w /work "$IMG" \
  sh -c "$POC" 2>&1)"
code=$?

ev="$EVID_DIR/poc-$ts-$$.json"
POC="$POC" CODE="$code" OUT="$out" TS="$ts" TARGET="$abs_target" IMG="$IMG" \
python3 -I - "$ev" <<'PY'
import json,os,sys
data={
 "kind":"poc-run",
 "timestamp":os.environ["TS"],
 "target":os.environ["TARGET"],
 "image":os.environ["IMG"],
 "poc":os.environ["POC"],
 "networkCut":True,
 "exitCode":int(os.environ["CODE"]),
 "pocReproduced":int(os.environ["CODE"])==0,
 "outputTail":os.environ["OUT"][-2000:],
}
open(sys.argv[1],"w").write(json.dumps(data,indent=2))
PY
echo "$ev"
exit $code
