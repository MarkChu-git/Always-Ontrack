#!/usr/bin/env bash
# Install one linux x86_64 prover for the formal-verification workflow. Each
# archive is checked against a pinned SHA-256 before it is unpacked, and the
# directory to add to PATH is printed. To bump a tool, change its URL and
# digest together.
#
#   install-formal-tools.sh <lean|fstar|dafny> <destination>
#
# TLC is fetched and verified by scripts/formal/tla-jar.sh.
set -euo pipefail

tool="${1:?usage: install-formal-tools.sh <lean|fstar|dafny> <destination>}"
destination="${2:?usage: install-formal-tools.sh <lean|fstar|dafny> <destination>}"
mkdir -p "$destination"

fetch() {
  local url="$1" checksum="$2" archive="$3"
  curl --fail --silent --show-error --location --retry 3 --output "$archive" "$url"
  printf '%s  %s\n' "$checksum" "$archive" | sha256sum --check --status
}

case "$tool" in
  lean)
    archive="${destination}/lean.tar.zst"
    fetch "https://github.com/leanprover/lean4/releases/download/v4.36.0/lean-4.36.0-linux.tar.zst" \
      "2b7ab1ed8b92d2e6abfaf41344823b510064dbc9c0260cac73eb496ab2dea6eb" "$archive"
    tar --extract --zstd --file "$archive" --directory "$destination"
    rm -f "$archive"
    echo "${destination}/lean-4.36.0-linux/bin"
    ;;
  fstar)
    archive="${destination}/fstar.tar.gz"
    fetch "https://github.com/FStarLang/FStar/releases/download/v2026.03.24/fstar-v2026.03.24-Linux-x86_64.tar.gz" \
      "16e69ee04b1302ca10295b071dac47946526d91be00685469ce20e6ff5f507f5" "$archive"
    tar --extract --gzip --file "$archive" --directory "$destination"
    rm -f "$archive"
    echo "${destination}/fstar/bin"
    ;;
  dafny)
    archive="${destination}/dafny.zip"
    fetch "https://github.com/dafny-lang/dafny/releases/download/v4.11.0/dafny-4.11.0-x64-ubuntu-22.04.zip" \
      "a46a9ff7cdd720f7955854c78e95df13f4cfe6b80691b05f8654fe19e8267179" "$archive"
    unzip -q "$archive" -d "$destination"
    rm -f "$archive"
    echo "${destination}/dafny"
    ;;
  *)
    echo "unknown tool: $tool" >&2
    exit 2
    ;;
esac
