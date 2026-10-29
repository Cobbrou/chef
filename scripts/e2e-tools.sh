#!/usr/bin/env bash
# Installs the pinned forge CLIs the desktop e2e suite drives (tea, fj) into
# .e2e/tools/bin. Idempotent; prints the bin directory on success:
#   export PATH="$(bash scripts/e2e-tools.sh):$PATH"
set -euo pipefail

TEA_VERSION="0.16.0"
FJ_VERSION="0.7.0"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tools="$root/.e2e/tools"
bin="$tools/bin"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "e2e-tools: unsupported OS $(uname -s) (linux only)" >&2
  exit 1
fi

case "$(uname -m)" in
  x86_64 | amd64)
    tea_asset="tea-$TEA_VERSION-linux-amd64"
    tea_sha256="9c142c8a0b31485eea2387031c1c404f12b7141075eb4ffbd7ced49441590636"
    fj_asset="forgejo-cli-x86_64-linux.tar.gz"
    fj_sha256="6803c12eed17bfadb40ba95da2a6ab58f9b4a7dc10eabfe3512fce7e2fe6216f"
    ;;
  aarch64 | arm64)
    tea_asset="tea-$TEA_VERSION-linux-arm64"
    tea_sha256="0e14a036322eeb1fc55e266acafeb8490e523ed99f9232034ae74861e2339879"
    fj_asset="forgejo-cli-aarch64-linux.tar.gz"
    fj_sha256="198987908e194704b4a350119596547bc95cd9b6518024d6d02c26f061cfce83"
    ;;
  *)
    echo "e2e-tools: unsupported architecture $(uname -m) (amd64 or arm64 only)" >&2
    exit 1
    ;;
esac

tea_url="https://dl.gitea.com/tea/$TEA_VERSION/$tea_asset"
fj_url="https://codeberg.org/forgejo-contrib/forgejo-cli/releases/download/v$FJ_VERSION/$fj_asset"

mkdir -p "$bin"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# download <url> <sha256> <dest>: fetch into the scratch dir and verify the checksum.
download() {
  curl -fsSL --retry 3 -o "$3" "$1"
  echo "$2  $3" | sha256sum -c --quiet -
}

# Each install records the verified asset checksum next to the binary, so a
# re-run with the same pins is a no-op and a pin change reinstalls.
installed() {
  [[ -x "$bin/$1" && -f "$tools/$1.sha256" && "$(cat "$tools/$1.sha256")" == "$2" ]]
}

if installed tea "$tea_sha256"; then
  echo "e2e-tools: tea $TEA_VERSION already installed" >&2
else
  download "$tea_url" "$tea_sha256" "$work/tea"
  install -m 0755 "$work/tea" "$bin/tea"
  echo "$tea_sha256" > "$tools/tea.sha256"
  echo "e2e-tools: installed tea $TEA_VERSION" >&2
fi

if installed fj "$fj_sha256"; then
  echo "e2e-tools: fj $FJ_VERSION already installed" >&2
else
  download "$fj_url" "$fj_sha256" "$work/fj.tar.gz"
  mkdir "$work/fj"
  tar -xzf "$work/fj.tar.gz" -C "$work/fj" fj
  install -m 0755 "$work/fj/fj" "$bin/fj"
  echo "$fj_sha256" > "$tools/fj.sha256"
  echo "e2e-tools: installed fj $FJ_VERSION" >&2
fi

echo "$bin"
