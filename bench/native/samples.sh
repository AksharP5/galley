#!/usr/bin/env bash
set -euo pipefail
out=$(mktemp -d)
xcrun xcresulttool export attachments --path "$1" --output-path "$out/files"
find "$out/files" -type f ! -name manifest.json -exec cat {} + | node "$(dirname "$0")/samples.mjs"
