#!/usr/bin/env bash
# Runs one Tirion session in its own process group, then clears that whole group, so nothing is left behind.
# read_slice is denied because it keeps failing with a PDF error. Tirion reads with the shell instead.
set -uo pipefail
cd "$NW_TARGET"
setsid timeout -k 10 "$NW_LIMIT" bash -c 'exec 3>&-; tirion --no-memory-auto-save --deny-tool read_slice --prompt "$NW_PROMPT"' > >(tee -a "$NW_LIVE") 2>&1 < /dev/null &
pid=$!
echo "$pid" > "$NW_LIVE.pid"
clear_group() { kill -KILL -- "-$pid" 2>/dev/null; rm -f "$NW_LIVE.pid"; }
trap 'clear_group; exit 143' TERM INT HUP
wait "$pid"; rc=$?
clear_group
exit "$rc"
