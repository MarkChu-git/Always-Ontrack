#!/usr/bin/env bash
# Resolve the pinned TLA+ tools jar, downloading and verifying it when absent.
# Prints the jar path. Override with TLA_JAR=/path/to/tla2tools.jar.
set -euo pipefail
TLA_VERSION="1.7.4"
TLA_SHA256="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"
jar="${TLA_JAR:-${XDG_CACHE_HOME:-$HOME/.cache}/ontrack-formal/tla2tools-${TLA_VERSION}.jar}"
if [ ! -f "$jar" ]; then
  mkdir -p "$(dirname "$jar")"
  curl -fsSL --retry 3 -o "$jar.part" \
    "https://github.com/tlaplus/tlaplus/releases/download/v${TLA_VERSION}/tla2tools.jar"
  mv "$jar.part" "$jar"
fi
echo "${TLA_SHA256}  ${jar}" | sha256sum -c --status || {
  echo "tla2tools.jar at $jar does not match the pinned sha256" >&2
  exit 1
}
echo "$jar"
