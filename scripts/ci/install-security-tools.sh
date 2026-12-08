#!/usr/bin/env bash
# Install one linux x86_64 security scanner. Each download is checked against
# the SHA-256 its upstream release publishes before it is unpacked, and the
# directory to add to PATH is printed. To bump a tool, change its URL and
# digest together.
#
#   install-security-tools.sh <gitleaks|osv-scanner|trivy|syft> <destination>
set -euo pipefail

usage="usage: install-security-tools.sh <gitleaks|osv-scanner|trivy|syft> <destination>"
tool="${1:?$usage}"
destination="${2:?$usage}"
mkdir -p "$destination"

fetch() {
  local url="$1" checksum="$2" file="$3"
  curl --fail --silent --show-error --location --retry 3 --output "$file" "$url"
  printf '%s  %s\n' "$checksum" "$file" | sha256sum --check --status
}

unpack() {
  local archive="$1" binary="$2"
  tar --extract --gzip --file "$archive" --directory "$destination" "$binary"
  rm -f "$archive"
}

case "$tool" in
  gitleaks)
    fetch "https://github.com/gitleaks/gitleaks/releases/download/v8.30.0/gitleaks_8.30.0_linux_x64.tar.gz" \
      "79a3ab579b53f71efd634f3aaf7e04a0fa0cf206b7ed434638d1547a2470a66e" "${destination}/gitleaks.tar.gz"
    unpack "${destination}/gitleaks.tar.gz" gitleaks
    ;;
  osv-scanner)
    fetch "https://github.com/google/osv-scanner/releases/download/v2.7.0/osv-scanner_linux_amd64" \
      "160c6253e2922e9e0a6a9771c5c4c40a4b3c6090b34a3cdd5e80c96cc2e4218b" "${destination}/osv-scanner"
    ;;
  trivy)
    fetch "https://github.com/aquasecurity/trivy/releases/download/v0.76.2/trivy_0.76.2_Linux-64bit.tar.gz" \
      "bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf" "${destination}/trivy.tar.gz"
    unpack "${destination}/trivy.tar.gz" trivy
    ;;
  syft)
    fetch "https://github.com/anchore/syft/releases/download/v1.57.1/syft_1.57.1_linux_amd64.tar.gz" \
      "bf52519eb57f675d47c07d43213cb6dff6449f3d6d1147ff6701ed91f44eef0c" "${destination}/syft.tar.gz"
    unpack "${destination}/syft.tar.gz" syft
    ;;
  *)
    echo "unknown tool: $tool" >&2
    exit 2
    ;;
esac

chmod +x "${destination}/${tool}"
echo "$destination"
