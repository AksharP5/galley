#!/usr/bin/env bash
set -euo pipefail
[[ ${1:-} == ios || ${1:-} == android ]] || { echo "Usage: $0 ios|android" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
revision=688d971d06951f9dd8103e895293726e4dfd7a33
# Expo Widgets emits absolute imports. Metro resolves them against the physical checkout path.
cd -P "$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/t3.XXXXXXXX")"
work=$PWD
git init -q
git fetch -q --depth 1 https://github.com/pingdotgg/t3code.git "$revision"
git checkout -q --detach FETCH_HEAD
pnpm --filter @t3tools/mobile... --filter @t3tools/scripts... install --frozen-lockfile
cd apps/mobile
cp "$here/GalleyThread.tsx" "$here/../replay.ts" src/
cp "$here/../../../src/index.ts" src/galley.ts
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
const file = "src/Stack.tsx";
const stack = readFileSync(file, "utf8");
const home = '"./features/layout/workspace/WorkspaceRootScreen"';
if (!stack.includes(home)) throw new Error("Home route changed");
writeFileSync(file, stack.replace(home, '"./GalleyThread"'));
JS
export APP_VARIANT=production MOBILE_VERSION_POLICY=appVersion T3CODE_MOBILE_UPDATES_ENABLED=0
export NODE_ENV=production EXPO_NO_TELEMETRY=1 EXPO_NO_DOTENV=1 EXPO_NO_GIT_STATUS=1
pnpm exec expo prebuild --no-install --platform "$1"
if [[ $1 == ios ]]; then
  cd ios
  pod install
  export GEM_HOME="$work/gems"
  gem install xcodeproj -v 1.27.0 --no-document
  cat "$here/ThreadTests.swift" "$here/../Samples.swift" > ThreadTests.swift
  ruby "$here/tests.rb"
  xcodebuild test -workspace T3Code.xcworkspace -scheme GalleyNative -configuration Release \
    -destination 'platform=iOS Simulator,name=iPhone 17' -quiet ONLY_ACTIVE_ARCH=YES \
    -resultBundlePath "$work/Thread.xcresult"
  xcrun xcresulttool get test-results summary --path "$work/Thread.xcresult"
  bash "$here/../samples.sh" "$work/Thread.xcresult"
else
  cd android
  export JAVA_HOME="${JAVA_HOME_17_X64:-$JAVA_HOME}"
  # AGP uses RelWithDebInfo even for release. Omit DWARF from intermediate objects
  # before the linker and Gradle each make another copy of the native libraries.
  printf '%s\n' '#!/bin/sh' 'exec "$@" -g0' > "$work/compile"
  chmod +x "$work/compile"
  export CMAKE_C_COMPILER_LAUNCHER="$work/compile" CMAKE_CXX_COMPILER_LAUNCHER="$work/compile"
  df -h .
  mkdir -p app/src/androidTest/java
  cp "$here/ThreadTest.java" app/src/androidTest/java/
  sed 's/^package fixture;/package com.t3tools.t3code;/' "$here/../Samples.java" > app/src/androidTest/java/Samples.java
  cat >> app/build.gradle <<'GRADLE'

android {
    testBuildType "release"
    defaultConfig { testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner" }
}
dependencies {
    androidTestImplementation "androidx.test:runner:1.6.2"
    androidTestImplementation "androidx.test.ext:junit:1.2.1"
}
GRADLE
  # R8 otherwise inlines shared classes that the separate instrumentation APK still needs.
  ./gradlew app:assembleRelease app:assembleReleaseAndroidTest -PreactNativeArchitectures=x86_64 \
    -Pandroid.enableMinifyInReleaseBuilds=false -Pandroid.enableShrinkResourcesInReleaseBuilds=false \
    --max-workers=2 --no-daemon --no-build-cache -Pkotlin.incremental=false -x lint
  out=${RUNNER_TEMP:-$work}/apks
  mkdir -p "$out"
  mv app/build/outputs/apk/{release,androidTest/release}/*.apk "$out/"
  df -h .
  echo "Android APKs in $out"
fi
