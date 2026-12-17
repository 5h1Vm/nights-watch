#!/usr/bin/env bash
# Run the Night's Watch agent through NVIDIA NIM (Nemotron).
# One-time setup:  omega login nvidia --api-key --key "$OMEGA_MODEL_API_KEY"
# omega strips the first path segment as the provider, so the real NIM id
# nvidia/nemotron-3-ultra-550b-a55b must be passed with a doubled nvidia/ prefix.
set -euo pipefail
cd "$(dirname "$0")/.."
MODEL="${NW_MODEL:-nvidia/nvidia/nemotron-3-ultra-550b-a55b}"
exec omega run --spec omega.agent.json --input "$*" --backend nvidia --model "$MODEL"
