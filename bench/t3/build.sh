#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
revision=3ee43adbec7ac14208fb6e6facaf86e9ed4d4dbb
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
  (cd apps/web && node_modules/.bin/vp build --outDir "dist/$1")
}
build control
git apply "$here/code.patch"
git apply "$here/keep.patch" "$here/host.patch"
build host
git apply -R "$here/keep.patch" "$here/host.patch"
pkg=apps/web/node_modules/@aksharp5/galley
mkdir -p "$pkg/src"
adapter() {
  local source=$1
  cp "$source/src/lines.css" "$pkg/src/"
  cp -R "$source/dist" "$source/package.json" "$pkg/"
  git apply "$source/bench/t3/galley.patch"
  build "$2"
}
if [[ -n ${PRIOR:-} ]]; then
  adapter "$PRIOR" prior
  git apply -R "$PRIOR/bench/t3/galley.patch"
fi
adapter "$here/../.." galley
