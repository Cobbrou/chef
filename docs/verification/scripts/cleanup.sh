#!/usr/bin/env bash
# Stop processes and remove temp directories left by withDesktop runs that crashed or timed out.
# Only touches chef-projects-e2e-* directories and the processes started from them. Never touches .e2e/verify.
set -euo pipefail

owned_pids() {
  local file pid command
  for file in /proc/[0-9]*/cmdline; do
    pid="${file#/proc/}"
    pid="${pid%/cmdline}"
    [ "$pid" = $$ ] && continue
    command="$({ tr '\0' ' ' <"$file"; } 2>/dev/null)" || continue
    [[ "$command" == *"$1"* ]] && echo "$pid"
  done
  return 0
}

lock="$(git rev-parse --show-toplevel)/.e2e/verify/drive.pid"
if [ -f "$lock" ] && kill -0 "$(cat "$lock")" 2>/dev/null; then
  echo "drive.sh is running (pid $(cat "$lock")); let it finish before cleaning up" >&2
  exit 1
fi

for directory in "${TMPDIR:-/tmp}"/chef-projects-e2e-*; do
  [ -d "$directory" ] || continue

  for pid in $(owned_pids "$directory"); do
    kill "$pid" 2>/dev/null && echo "stopped $pid ($directory)" || true
  done

  for _ in $(seq 1 30); do
    [ -z "$(owned_pids "$directory")" ] && break
    sleep 1
  done

  if [ -n "$(owned_pids "$directory")" ]; then
    echo "processes from $directory still running; not removing it" >&2
    exit 1
  fi

  rm -rf "$directory"
  echo "removed $directory"
done
