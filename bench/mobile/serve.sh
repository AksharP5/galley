#!/usr/bin/env bash
set -euo pipefail
web="${T3:?Build the T3 fixture first}/apps/web/dist/galley"
{
  cat "$web/fixture.html"
  echo '<script>'
  cat "$(dirname "$0")/timeline.js"
  echo '</script>'
} > "$web/mobile.html"
exec python3 -m http.server 9153 --bind 127.0.0.1 --directory "$web"
