#!/usr/bin/env bash
# After a crash: stop a Tirion left behind by the crew, so two never edit the same file.
# Only the crew's own process groups are searched. Tirion sessions started anywhere else are left alone.
cd "$(dirname "$0")/../.."
P="$(cat .omega/crew/tirion-live.log.pid 2>/dev/null)"
[[ "$P" =~ ^[0-9]+$ ]] && pkill -9 -x -g "$P" tirion
pkill -9 -x -g 0 tirion
exit 0
