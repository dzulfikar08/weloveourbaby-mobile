#!/usr/bin/env bash
# Sideload release APK signed with keystore/keystore.properties (gitignored; see docs/ci-release.md).
#
#   scripts/build-apk.sh      -> dist/weloveourbaby-<version>-<versionCode>.apk
#
# ARCHS overrides the ABIs (default arm64-v8a, which every phone from the last ~8 years has).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"

if [ ! -f keystore/keystore.properties ]; then
  echo "missing keystore/keystore.properties: an APK signed with the debug key cannot update an installed one" >&2
  exit 1
fi

ARCHS="${ARCHS:-arm64-v8a}"
# Minutes since 2024-01-01 UTC (plugins/with-version-code.js reads it).
export WLOB_VERSION_CODE="$(( ($(date -u +%s) - 1704067200) / 60 ))"
VERSION="$(node -p "require('./app.json').expo.version")"

bunx expo prebuild -p android --no-install --clean 2>&1 | tail -3
grep -q 'signingConfigs.release' android/app/build.gradle

mkdir -p dist
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures="$ARCHS")
OUT="$ROOT/dist/weloveourbaby-$VERSION-$WLOB_VERSION_CODE.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$OUT"
echo "versionCode $WLOB_VERSION_CODE"
ls -la "$OUT"
