#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
revision=86774b4fa98fa4c91a13b7ee00260d8c6212dc12
: "${T3:?Set T3 to a new empty directory}"
cd "$T3"
[[ -z $(ls -A) ]] || { echo "Use an empty directory for the temporary clone" >&2; exit 1; }
git init -q
git fetch -q --depth 1 https://github.com/pingdotgg/t3code.git "$revision"
git checkout -q --detach FETCH_HEAD
pnpm --filter @t3tools/web... install --frozen-lockfile --ignore-scripts
cp "$here/fixture.tsx" apps/web/src/
cp "$here/fixture.html" apps/web/
git apply "$here/fixture.patch"
export T3CODE_WEB_SOURCEMAP=0
build() {
  (cd apps/web && node_modules/.bin/vp build --outDir "$1")
}
build control
git apply "$here/code.patch"
git apply "$here/keep.patch" "$here/host.patch"
build host
git apply -R "$here/keep.patch" "$here/host.patch"
pkg=apps/web/node_modules/@aksharp5/galley
mkdir -p "$pkg/src"
cp "$here/../../src/lines.css" "$pkg/src/"
cp -R "$here/../../dist" "$here/../../package.json" "$pkg/"
git apply "$here/galley.patch"
build galley
