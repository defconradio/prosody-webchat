#!/usr/bin/env bash
set -euo pipefail

# Pinned self-hosted Converse.js release (verified against npm dist.integrity).
CONVERSE_VERSION="14.0.1"
CONVERSE_SHA512="9z+cqAxTwvBTFEmomCTsnA+d0drP4sS/NyE6mRPh7+4nVdv6cJMayFdYs54lL6fSJX4jJ9mX2FbyDnNdsApd1A=="
TARBALL_URL="https://registry.npmjs.org/converse.js/-/converse.js-${CONVERSE_VERSION}.tgz"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
TARGET_DIR="${REPO_ROOT}/web/vendor/converse"
VERSION_FILE="${TARGET_DIR}/.version"

if [ -f "${VERSION_FILE}" ] && [ "$(cat "${VERSION_FILE}")" = "${CONVERSE_VERSION}" ] && [ -f "${TARGET_DIR}/converse.min.js" ]; then
  echo "Converse.js ${CONVERSE_VERSION} is already installed in ${TARGET_DIR}."
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT
TARBALL="${TMP_DIR}/converse.tgz"

echo "Downloading converse.js ${CONVERSE_VERSION} from registry.npmjs.org..."
curl -fsSL "${TARBALL_URL}" -o "${TARBALL}"

compute_sha512_b64() {
  if command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha512 -binary "$1" | openssl base64 -A
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import base64, hashlib, sys; print(base64.b64encode(hashlib.sha512(open(sys.argv[1], "rb").read()).digest()).decode())' "$1"
  elif command -v node >/dev/null 2>&1; then
    node -e 'const fs = require("fs"), crypto = require("crypto"); console.log(crypto.createHash("sha512").update(fs.readFileSync(process.argv[1])).digest("base64"));' "$1"
  else
    echo "Error: openssl, python3, or node is required to verify SHA-512 integrity." >&2
    exit 1
  fi
}

ACTUAL_SHA512="$(compute_sha512_b64 "${TARBALL}")"
if [ "${ACTUAL_SHA512}" != "${CONVERSE_SHA512}" ]; then
  echo "Error: SHA-512 mismatch for converse.js ${CONVERSE_VERSION}!" >&2
  echo "  expected: ${CONVERSE_SHA512}" >&2
  echo "  actual:   ${ACTUAL_SHA512}" >&2
  exit 1
fi

EXTRACT_DIR="${TMP_DIR}/extract"
mkdir -p "${EXTRACT_DIR}"
tar -xzf "${TARBALL}" -C "${EXTRACT_DIR}" package/dist

if [ ! -f "${EXTRACT_DIR}/package/dist/converse.min.js" ] || [ ! -f "${EXTRACT_DIR}/package/dist/converse.min.css" ]; then
  echo "Error: extracted package is missing dist/converse.min.js or dist/converse.min.css." >&2
  exit 1
fi

rm -rf "${TARGET_DIR}"
mkdir -p "$(dirname "${TARGET_DIR}")"
mv "${EXTRACT_DIR}/package/dist" "${TARGET_DIR}"
# Strip large source maps not needed in production static serving.
find "${TARGET_DIR}" -name '*.map' -delete
printf '%s\n' "${CONVERSE_VERSION}" > "${VERSION_FILE}"

echo "Installed verified Converse.js ${CONVERSE_VERSION} into ${TARGET_DIR}."
