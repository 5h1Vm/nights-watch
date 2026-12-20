#!/usr/bin/env bash
# Autonomous multi-target campaign: fix every discovered target, one after another,
# in a single run. No per-target values are hardcoded; targets are auto-discovered
# from ./targets (every immediate subdirectory that is a git checkout).
set -uo pipefail
cd "$(dirname "$0")/../.."

REPORT_DIR=".omega/crew"
REPORT="$REPORT_DIR/campaign-report.md"
mkdir -p "$REPORT_DIR"

ran_targets=()

# Auto-discover targets: every immediate subdirectory of ./targets that is a git checkout.
targets=()
for d in ./targets/*/; do
  [[ -d "$d" ]] || continue
  if [[ -e "$d/.git" ]]; then
    targets+=("$d")
  fi
done

for d in "${targets[@]:-}"; do
  [[ -n "$d" ]] || continue
  name="$(basename "$d")"
  project="${NW_SONAR_ORG:-5h1vm}_${name}"

  export NW_TARGET="$d"
  export NW_SONAR_PROJECT="$project"
  export NW_CREW_DIR=".omega/crew/${name}"
  export NW_STATE="runs/nightshift-${name}-state.json"
  export NW_SHIFT_NO_HOLD=1
  # Do NOT set NW_SOURCES or NW_EXCLUSIONS: rescan.sh uses its generic defaults.

  if [[ "${NW_FRESH:-}" == "1" ]]; then
    rm -rf "$NW_CREW_DIR"
    rm -f "$NW_STATE"
  fi

  mkdir -p "$NW_CREW_DIR"

  # Reset the target to its baseline (ignore errors: a dirty target still gets rescanned).
  git -C "$d" checkout -- . 2>/dev/null || true

  # Baseline rescan: fail-closed — if it fails, skip this target and continue.
  if ! bash src/crew/rescan.sh; then
    echo "skipped $name: baseline scan failed (e.g. over the SonarCloud LOC limit)"
    continue
  fi

  npx --no-install tsx src/crew/omega/nightshift.ts

  ran_targets+=("$name")
done

# Write the campaign report.
{
  echo "# The Night's Watch - Campaign Report"
  echo "*Autonomous multi-target campaign run — each target scanned, shifted, and verified, one after another.*"
  echo ""

  if [[ ${#ran_targets[@]} -gt 0 ]]; then
    for name in "${ran_targets[@]}"; do
      target_report=".omega/crew/${name}/night-report.md"
      echo "## Target: $name"
      echo ""
      if [[ -f "$target_report" ]]; then
        cat "$target_report"
      else
        echo "_(no night-report.md produced for this target)_"
      fi
      echo ""
    done
  fi
} > "$REPORT"

echo "$REPORT"
