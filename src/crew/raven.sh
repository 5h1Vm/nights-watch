#!/usr/bin/env bash
# Raven: write the honest morning report from evidence ONLY. No evidence pair for
# a finding => it is not claimed as fixed. Deterministic (a reporter cannot lie).
set -uo pipefail
cd "$(dirname "$0")/../.."
CREW="${NW_CREW_DIR:-.omega/crew}"
OUT="$CREW/report.md"
python3 -I - "$CREW" "$OUT" <<'PY'
import json,os,sys,glob,datetime
crew,out=sys.argv[1],sys.argv[2]
evd=os.path.join(crew,"evidence")
pairs=[]
for bef in sorted(glob.glob(os.path.join(evd,"*.before.json"))):
    slug=os.path.basename(bef)[:-len(".before.json")]
    aft=os.path.join(evd,slug+".after.json")
    if not os.path.exists(aft): continue
    b=json.load(open(bef)); a=json.load(open(aft))
    diff=os.path.join(crew,"fixes",slug+".diff")
    pairs.append((slug,b,a,diff if os.path.exists(diff) else None))
verified=[p for p in pairs if p[1]["pocReproduced"] and not p[2]["pocReproduced"]]
L=[]
L.append("# The Night's Watch — Morning Report")
L.append("")
L.append(f"*Dawn of {datetime.date.today().isoformat()}. The watch has ended; here is what was found and what was mended.*")
L.append("")
L.append(f"**Findings proven and slain this night: {len(verified)} of {len(pairs)} attempted.**")
L.append("")
L.append("Every claim below is backed by a proof run in a disposable, network-severed sandbox. "
         "No proof, no claim — that is the law of this watch.")
L.append("")
for slug,b,a,diff in pairs:
    slain = b["pocReproduced"] and not a["pocReproduced"]
    L.append(f"## {slug}")
    L.append("")
    L.append(f"- **Verdict:** {'SLAIN — vulnerability proven real, then proven dead.' if slain else 'NOT VERIFIED — evidence inconclusive; left for a human.'}")
    L.append(f"- **Before (the raven saw it live):** `pocReproduced={b['pocReproduced']}`, network cut = `{b['networkCut']}`")
    L.append(f"    - {b['outputTail']}")
    L.append(f"- **After the Blacksmith's work:** `pocReproduced={a['pocReproduced']}`")
    L.append(f"    - {a['outputTail']}")
    if diff:
        L.append(f"- **The fix** (`{os.path.relpath(diff)}`):")
        L.append("")
        L.append("```diff")
        L.append(open(diff).read().rstrip())
        L.append("```")
    L.append("")
L.append("---")
L.append("*Only findings with a runnable proof of concept are judged here. "
         "Findings without one are not dressed up as victories; they wait for a waking hand.*")
open(out,"w").write("\n".join(L)+"\n")
print(f"wrote {out} covering {len(pairs)} finding(s), {len(verified)} verified-slain")
PY
