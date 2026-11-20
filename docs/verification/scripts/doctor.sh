#!/usr/bin/env bash
# Read-only: is this checkout worth driving? Exits 1 on the first blocking problem.
set -uo pipefail

root="$(git rev-parse --show-toplevel)"
package="$root/apps/desktop/out/Chef-$(uname -s | tr '[:upper:]' '[:lower:]')-x64"
status=0

ok() { printf 'ok    %s\n' "$1"; }
fail() {
  printf 'FAIL  %s\n' "$1"
  status=1
}

command -v bun >/dev/null && ok "bun $(bun --version)" || fail "bun not on PATH"

if command -v node >/dev/null; then
  version="$(node -p 'process.versions.node')"
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 19) ? 0 : 1)' &&
    ok "node $version (>= 22.19, Pi enabled)" || fail "node $version < 22.19: Pi is disabled in the daemon"
else
  fail "node not on PATH: the packaged daemon runs on system Node"
fi

command -v git >/dev/null && ok "git $(git --version | cut -d' ' -f3)" || fail "git not on PATH"

if [ "$(uname -s)" = Linux ] && [ -z "${DISPLAY:-}" ]; then
  command -v xvfb-run >/dev/null && ok "no DISPLAY, xvfb-run available" || fail "no DISPLAY and no xvfb-run"
fi

browsers="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
if compgen -G "$browsers/ffmpeg-*" >/dev/null; then
  ok "Playwright ffmpeg in $browsers"
else
  fail "no Playwright ffmpeg: video recording hangs launch; run: (cd apps/desktop && bunx playwright install ffmpeg)"
fi

if [ -x "$package/Chef" ] || [ -d "$package/Chef.app" ]; then
  ok "package $package"
  stale="$(find "$root/apps/desktop/src" "$root/apps/daemon/src" "$root/packages" -path '*/node_modules' -prune -o -type f -newer "$package" -print 2>/dev/null | head -5)"
  if [ -n "$stale" ]; then
    fail "package is older than these sources; run: bun run package:desktop"
    printf '      %s\n' $stale
  else
    ok "package is newer than apps/desktop/src, apps/daemon/src and packages/"
  fi
  (cd "$root/apps/daemon" && node -e 'new (require("better-sqlite3"))(":memory:").close(); require("node-pty")') 2>/dev/null &&
    ok "native modules load on system Node" || fail "better-sqlite3 or node-pty does not load on system Node; run: bun run package:desktop"
else
  fail "no package at $package; run: bun run package:desktop"
fi

leftovers="$(find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'chef-projects-e2e-*' 2>/dev/null)"
[ -z "$leftovers" ] && ok "no stranded fixture directories" || fail "stranded fixture directories; run: docs/verification/scripts/cleanup.sh"

exit $status
