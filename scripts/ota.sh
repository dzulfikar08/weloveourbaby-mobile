#!/usr/bin/env bash
# Publish an over-the-air JS update (EAS Update, expo-updates) for WeLoveOurBaby. Policy and rollback: docs/ota.md.
#
#   scripts/ota.sh "Fix the dose list on small phones"       production, android + ios
#   scripts/ota.sh --platform android "Copy fix"             one platform only
#   scripts/ota.sh --channel preview "Try the new notice"    preview channel (needs a binary built for it)
#   scripts/ota.sh --runtime                                 print the runtimeVersion of this commit, publish nothing
#   scripts/ota.sh --platform android --runtime-version <hash> "Copy fix"
#                                                            target the runtimeVersion a binary really carries (see below)
#
# Steps: typecheck + unit tests, then a release `expo export` (bundle sanity checks), then `eas update` with that
# bundle. Prints the update group id. Nothing is uploaded to a store.
#
# JS and asset changes only. A change that touches native code (plugins/), native config (app.json, permissions,
# `version`), a native dependency or the lockfile changes the fingerprint runtimeVersion: the update would then
# target a runtimeVersion that no installed binary has, so nobody receives it. Ship a new binary for those
# (docs/ota.md "When OTA is not enough").
#
# --runtime-version: the Gradle build computes the fingerprint while it runs (generated files already exist), so a
# binary can carry a runtimeVersion that `--runtime` (computed on a clean tree) does not print. The release
# workflows print the value the binary really embeds (step summary); pass that here (one platform).
#
# Needs: bun, jq and an EAS login (`bunx eas-cli login`, owner dzulfikar08) or EXPO_TOKEN
# (~/.config/weloveourbaby/expo-token). EAS Update code signing needs a paid EAS plan the account does not
# have, so updates are unsigned.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
EAS=(bunx "eas-cli@${EAS_CLI_VERSION:-25.1.1}")

usage() { sed -n '2,9p' "$0" >&2; exit 2; }

channel=production platform=all message= runtime_only=0 runtime_override=
while [ $# -gt 0 ]; do
  case $1 in
    --channel) channel=${2:?--channel needs production or preview}; shift ;;
    --platform) platform=${2:?--platform needs android, ios or all}; shift ;;
    --runtime) runtime_only=1 ;;
    --runtime-version) runtime_override=${2:?--runtime-version needs the hash of the installed binary}; shift ;;
    -h|--help) usage ;;
    --) shift; message=${message:+$message }$*; break ;;
    -*) echo "unknown option: $1" >&2; usage ;;
    *) message=${message:+$message }$1 ;;
  esac
  shift
done
[ "$runtime_only" = 1 ] || [ -n "$message" ] || { echo "an update message is required" >&2; usage; }
case $channel in production|preview) ;; *) echo "channel must be production or preview" >&2; exit 2 ;; esac
case $platform in android|ios|all) ;; *) echo "platform must be android, ios or all" >&2; exit 2 ;; esac
[ -z "$runtime_override" ] || [ "$platform" != all ] || { echo "--runtime-version needs --platform android or ios (the hash is per platform)" >&2; exit 2; }
[ -z "$runtime_override" ] || [[ $runtime_override =~ ^[0-9a-f]{40}$ ]] || { echo "--runtime-version must be the 40-character hash" >&2; exit 2; }
command -v jq > /dev/null || { echo "jq is required" >&2; exit 1; }

step() { printf '\n== %s ==\n' "$*"; }
fail() { echo "ota: $*" >&2; exit 1; }

if [ "$runtime_only" = 1 ]; then
  for p in android ios; do
    [ "$platform" = all ] || [ "$platform" = "$p" ] || continue
    echo "$p  $(bunx expo-updates runtimeversion:resolve --platform "$p" | tail -n 1 | jq -r .runtimeVersion)"
  done
  exit 0
fi

# The token file is for local runs without `eas login`; CI passes EXPO_TOKEN itself.
if [ -z "${EXPO_TOKEN:-}" ] && [ -r "$HOME/.config/weloveourbaby/expo-token" ]; then
  EXPO_TOKEN=$(tr -d '\n' < "$HOME/.config/weloveourbaby/expo-token")
  export EXPO_TOKEN
fi

step "1. checks"
bunx tsrs --noEmit
TZ=Asia/Jakarta bun test ./src/

export NODE_ENV=production

publish() {
  local p=$1 out=$ROOT/dist/ota-$1 json
  json=$(mktemp)

  step "2. $p: export"
  rm -rf "$out"
  bunx expo export --clear --platform "$p" --output-dir "$out" > /dev/null
  local bundle
  bundle=$(find "$out/_expo/static/js/$p" \( -name '*.hbc' -o -name '*.js' \) | head -n 1)
  [ -f "$bundle" ] || fail "$p: no JS bundle in $out"
  # Metro with a bad cache can bundle without the app's routes and say nothing; this settings key is in app code only.
  LC_ALL=C grep -aqF 'wlob.ai.settings' "$bundle" || fail "$p: bundle holds no app code"
  echo "   bundle $(basename "$bundle") $(stat -c %s "$bundle") bytes, app code present"

  local runtime=$runtime_override
  if [ -z "$runtime" ]; then
    runtime=$(bunx expo-updates runtimeversion:resolve --platform "$p" | tail -n 1 | jq -r .runtimeVersion)
    [ -n "$runtime" ] && [ "$runtime" != null ] || fail "$p: runtimeVersion did not resolve"
  fi

  step "3. $p: eas update --channel $channel (runtimeVersion $runtime)"
  if [ -n "$runtime_override" ]; then
    # eas-cli takes the runtimeVersion from the app config: pin it for this one call with a throw-away dynamic config.
    [ ! -e app.config.js ] || fail "app.config.js exists; remove it before using --runtime-version"
    printf 'module.exports = ({ config }) => ({ ...config, runtimeVersion: process.env.OTA_RUNTIME_VERSION });\n' > app.config.js
    trap 'rm -f "$ROOT/app.config.js"' EXIT
    export OTA_RUNTIME_VERSION=$runtime
  fi
  "${EAS[@]}" update --channel "$channel" --platform "$p" --message "$message" \
    --skip-bundler --input-dir "$out" --environment "$channel" \
    --non-interactive --json > "$json"
  local group
  rm -f "$ROOT/app.config.js"
  group=$(jq -r '[.[]? | .group] | map(select(. != null)) | .[0] // empty' "$json")
  [ -n "$group" ] || { cat "$json" >&2; fail "$p: eas update printed no update group id"; }
  rm -f "$json"
  RESULTS+=("$p  channel=$channel  runtimeVersion=$runtime  group=$group")
}

RESULTS=()
if [ "$platform" = all ]; then
  publish android
  publish ios
else
  publish "$platform"
fi

step "published"
printf '%s\n' "${RESULTS[@]}"
echo "view:     bunx eas-cli update:view <group>   (dashboard: https://expo.dev/accounts/dzulfikar08/projects/weloveourbaby/updates)"
echo "rollback: bunx eas-cli update:rollback <group> --non-interactive   (the group must be the latest of its runtimeVersion; docs/ota.md)"
