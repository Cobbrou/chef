#!/usr/bin/env bash
# Run Playwright desktop specs against the packaged app and keep the evidence.
# Usage: docs/verification/scripts/drive.sh <spec filter> [playwright args...]
set -euo pipefail

if [ $# -eq 0 ]; then
  echo "usage: $0 <spec filter> [playwright args...]" >&2
  exit 2
fi

root="$(git rev-parse --show-toplevel)"
evidence="${CHEF_VERIFY_EVIDENCE:-$root/.e2e/verify/$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$evidence/video" "$root/.e2e/verify"
lock="$root/.e2e/verify/drive.pid"
if [ -f "$lock" ] && kill -0 "$(cat "$lock")" 2>/dev/null; then
  echo "another drive.sh is running (pid $(cat "$lock"))" >&2
  exit 1
fi
echo $$ >"$lock"
trap 'rm -f "$lock"' EXIT
git -C "$root" rev-parse HEAD >"$evidence/commit.txt"
git -C "$root" status --short >>"$evidence/commit.txt"

runner=()
if [ "$(uname -s)" = Linux ] && [ -z "${DISPLAY:-}" ]; then runner=(xvfb-run -a); fi

cd "$root/apps/desktop"
set +e
CHEF_VERIFY_EVIDENCE="$evidence" \
  CHEF_E2E_VIDEO_DIR="$evidence/video" \
  PLAYWRIGHT_JSON_OUTPUT_NAME="$evidence/results.json" \
  "${runner[@]}" bunx playwright test --config playwright.config.ts \
  --reporter=list,json --output "$evidence/test-results" "$@" 2>&1 | tee "$evidence/run.log"
code=${PIPESTATUS[0]}
set -e

echo "evidence: $evidence"
exit "$code"
