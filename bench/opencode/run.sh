#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
host=$(cd "${1:?Pass the path to the pinned OpenCode checkout}" && pwd)
repetitions=${2:-4}
[[ $repetitions =~ ^[1-9][0-9]*$ ]] || { echo 'Expected a positive repetition count' >&2; exit 1; }
revision=3bd0a5fad1d1002a62a35553326043fcb19b8692
[[ $(git -C "$host" rev-parse HEAD) == "$revision" ]] || { echo "Expected OpenCode $revision" >&2; exit 1; }
git -C "$host" diff --exit-code HEAD -- packages/tui/src packages/tui/test packages/client/src >/dev/null
cd "$host/packages/tui"
work=$(mktemp -d "$PWD/.galley.XXXXXXXX")
trap 'rm -r -- "$work"' EXIT
cp -R src test package.json bunfig.toml tsconfig.json "$work/"
cd "$work"
# Use the same disposable copy of the Solid client in all three builds.
mkdir -p perf client node_modules/@opencode node_modules/@aksharp5/galley
cp -R "$host/packages/client/"{src,test,package.json,tsconfig.json} client/
ln -s "$host/packages/client/node_modules" client/node_modules
ln -s "$work/client" node_modules/@opencode/client
cp -R "$here/../../dist" "$here/../../package.json" node_modules/@aksharp5/galley/
cp "$here"/{build,stream}.ts perf/
for file in test/fixture/app.ts test/session-{backfill-disclosure,mount-budget}.test.tsx; do
  sed -i 's/Bun.serve({ port: 0,/Bun.serve({ hostname: "127.0.0.1", port: 0,/' "$file"
  grep -Fq 'Bun.serve({ hostname: "127.0.0.1"' "$file"
done
export NODE_ENV=production
bun perf/build.ts baseline
sed -i '/const connection = createClientConnection(api, {/a\      flushInterval: 0,' src/context/client.tsx
grep -Fq 'flushInterval: 0,' src/context/client.tsx
bun perf/build.ts direct
cp "$host/packages/tui/src/context/client.tsx" src/context/client.tsx
patch -s -p1 < "$here/frame.patch"
bun perf/build.ts timed
if [[ ${TEST_HOST:-0} == 1 ]]; then
  bun test --timeout 30000 ./client/test/solid-connection.test.ts >&2
  bun test --timeout 30000 \
    test/session-{find,permission-order,backfill-disclosure,resize-window,mount-budget}.test.tsx \
    test/{markdown-streaming,plugin-markdown,cli/tui/markdown-table-border}.test.tsx >&2
fi
for scenario in short burst; do
  for ((i=0;i<repetitions;i++)); do
    order=(baseline direct timed)
    if ((i%2)); then order=(timed direct baseline); fi
    for variant in "${order[@]}"; do
      timeout 45 bun "$variant/stream.js" "$scenario" "$variant" > console.log || { tail -c 2000 console.log >&2; exit 1; }
      cat sample.json
      if [[ -f "$scenario.ref" ]]; then diff -u "$scenario.ref" screen.txt; else cp screen.txt "$scenario.ref"; fi
    done
  done
done
