#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
host=$(cd "${1:?Pass the path to the pinned OpenCode checkout}" && pwd)
repetitions=${2:-4}
[[ $repetitions =~ ^[1-9][0-9]*$ ]] || { echo 'Expected a positive repetition count' >&2; exit 1; }
revision=27c5682eff5a840fbae01314fab10109c64f0d06
[[ $(git -C "$host" rev-parse HEAD) == "$revision" ]] || { echo "Expected OpenCode $revision" >&2; exit 1; }
git -C "$host" diff --exit-code HEAD -- packages/tui/src packages/tui/test packages/client/src >/dev/null
cd "$host/packages/tui"
work=$(mktemp -d "$PWD/.galley.XXXXXXXX")
trap 'rm -r -- "$work"' EXIT
cp -R src test package.json bunfig.toml tsconfig.json "$work/"
cd "$work"
mkdir -p perf node_modules/@aksharp5/galley
cp -R "$here/../../dist" "$here/../../package.json" node_modules/@aksharp5/galley/
cp "$here"/{build,stream}.ts perf/
for file in test/fixture/app.ts test/session-{backfill-disclosure,mount-budget}.test.tsx; do
  sed -i 's/Bun.serve({ port: 0,/Bun.serve({ hostname: "127.0.0.1", port: 0,/' "$file"
  grep -Fq 'Bun.serve({ hostname: "127.0.0.1"' "$file"
done
export NODE_ENV=production
bun perf/build.ts baseline
patch -s -p1 < "$here/text-part.patch"
bun perf/build.ts candidate
if [[ ${TEST_HOST:-0} == 1 ]]; then
  bun test --timeout 30000 \
    test/session-{find,permission-order,backfill-disclosure,resize-window,mount-budget}.test.tsx \
    test/{markdown-streaming,plugin-markdown,cli/tui/markdown-table-border}.test.tsx >&2
fi
for scenario in short burst; do
  for ((i=0;i<repetitions;i++)); do
    order=(baseline candidate)
    if ((i%2)); then order=(candidate baseline); fi
    for variant in "${order[@]}"; do
      timeout 45 bun "$variant/stream.js" "$scenario" "$variant" > console.log || { tail -c 2000 console.log >&2; exit 1; }
      cat sample.json
      if [[ -f "$scenario.ref" ]]; then diff -u "$scenario.ref" screen.txt; else cp screen.txt "$scenario.ref"; fi
    done
  done
done
