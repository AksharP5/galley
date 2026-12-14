#!/usr/bin/env bash
set -euo pipefail
serve() {
  local web="${T3:?Build the T3 fixture first}/apps/web/dist/$1"
  {
    cat "$web/fixture.html"
    echo '<script>'
    cat "$(dirname "$0")/timeline.js"
    echo '</script>'
  } > "$web/mobile.html"
  exec python3 -m http.server "$2" --bind 127.0.0.1 --directory "$web"
}
serve galley 9153 &
galley=$!
serve control 9154 &
control=$!
trap 'kill "$galley" "$control" 2>/dev/null || true' EXIT
wait "$galley" "$control"
