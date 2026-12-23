#!/usr/bin/env bash
# Starts the target app in containers with a fresh database and runs its tests with coverage on.
# Exit 0: all pass. Exit 3: the tests could not run at all. Anything else: a test failed.
set -uo pipefail
cd "$(dirname "$0")/../.."
T="$(realpath "${NW_TARGET:-targets/nodegoat}")"; DEPS="$PWD/.omega/deps/$(basename "$T")"; N="nw-app-$$"
IMG=node:20-bookworm-slim
command -v docker >/dev/null && docker info >/dev/null 2>&1 || { echo "Docker is not running"; exit 3; }
if [[ ! -d "$DEPS/node_modules" ]]; then
  mkdir -p "$DEPS"; cp "$T"/package*.json "$DEPS"/
  timeout 600 docker run --rm -v "$DEPS":/d -w /d -u "$(id -u):$(id -g)" -e HOME=/tmp "$IMG" npm ci --ignore-scripts >/dev/null 2>&1 || { rm -rf "$DEPS"; echo "The packages could not be installed"; exit 3; }
fi
trap 'docker rm -f "$N-db" "$N" >/dev/null 2>&1; docker network rm "$N" >/dev/null 2>&1' EXIT
docker network create "$N" >/dev/null && docker run -d --name "$N-db" --network "$N" mongo:4.4 >/dev/null || { echo "The database did not start"; exit 3; }
for _ in $(seq 30); do docker exec "$N-db" mongo --quiet --eval 'db.version()' >/dev/null 2>&1 && break; sleep 1; done
rm -rf "$T/coverage"
timeout 300 docker run --rm --name "$N" --network "$N" -v "$T":/app -v "$DEPS/node_modules":/app/node_modules:ro -w /app \
  -u "$(id -u):$(id -g)" -e HOME=/tmp -e MONGODB_URI="mongodb://$N-db:27017/app" "$IMG" sh test/app/run.sh 2>&1 | grep -v '^npm'
rc=${PIPESTATUS[0]}
[[ "$rc" -ne 0 ]] && rc=1 # 3 is kept for "could not run at all"
exit "$rc"
