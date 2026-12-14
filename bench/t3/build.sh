#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
revision=3ee43adbec7ac14208fb6e6facaf86e9ed4d4dbb
if [[ ${1:-} == --app ]]; then
  revision=4e011830958d9a9bb8578713f8e49f288757879f
fi
: "${T3:?Set T3 to a new empty directory}"
cd "$T3"
[[ -z $(ls -A) ]] || { echo "Use an empty directory for the temporary clone" >&2; exit 1; }
git init -q
git fetch -q --depth 1 https://github.com/pingdotgg/t3code.git "$revision"
git checkout -q --detach FETCH_HEAD
# Use local Chromium and omit the release license manifest in both test builds.
git apply "$here/fixture.patch"
if [[ ${1:-} == --app ]]; then
  pnpm --filter @t3tools/web... --filter t3... --filter @t3tools/scripts... install --frozen-lockfile
  export GALLEY_FIXTURE=0
else
  pnpm --filter @t3tools/web... install --frozen-lockfile --ignore-scripts
  cp "$here/fixture.tsx" apps/web/src/
  cp "$here/fixture.html" apps/web/
  export GALLEY_FIXTURE=1
fi
export T3CODE_WEB_SOURCEMAP=0
build() {
  (cd apps/web && node_modules/.bin/vp build --outDir "dist/$1")
}
if [[ ${1:-} == --app ]]; then build stock; else build control; fi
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
git apply "$here"/{follow,highlight}.patch
# The app already includes the streaming tokenizer and selection fixes.
if [[ ${1:-} != --app ]]; then git apply "$here"/{code,keep}.patch; fi
git apply "$here/host.patch"
build host
git apply -R "$here/host.patch"
copy_package "$here/../.."
git apply "$here/galley.patch"
build galley
if [[ ${1:-} == --app ]]; then
  mv apps/web/dist .galley-builds
  ln -s ../../.galley-builds/galley apps/web/dist
fi
