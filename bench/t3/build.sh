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
if [[ -n ${FOLLOW:-} ]]; then
  git apply "$here/follow.patch"
  build follow
  git apply -R "$here/follow.patch"
fi
pkg=apps/web/node_modules/@aksharp5/galley
mkdir -p "$pkg/src"
copy_package() {
  cp "$1/src/lines.css" "$pkg/src/"
  cp -R "$1/dist" "$1/package.json" "$pkg/"
}
if [[ -n ${PRIOR:-} ]]; then
  copy_package "$PRIOR"
  patches=("$PRIOR"/bench/t3/{code,galley}.patch)
  for patch in "$PRIOR"/bench/t3/{follow,highlight}.patch; do
    if [[ -f $patch ]]; then patches+=("$patch"); fi
  done
  git apply "${patches[@]}"
  build prior
  if [[ -n ${FOLLOW:-} && ! -f $PRIOR/bench/t3/follow.patch ]]; then
    git apply "$here/follow.patch"
    build scroll
    git apply -R "$here/follow.patch"
  fi
  git apply -R "${patches[@]}"
fi
git apply "$here"/{code,follow,highlight}.patch
git apply "$here"/{keep,host}.patch
build host
git apply -R "$here"/{keep,host}.patch
copy_package "$here/../.."
git apply "$here/galley.patch"
build galley
