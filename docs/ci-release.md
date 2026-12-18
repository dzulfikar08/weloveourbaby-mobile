# CI: checks, release builds and OTA updates

The workflows in `.github/workflows/`. The repo is public, so GitHub-hosted runners (macOS included) cost nothing.

| Workflow | Runs on | Secrets | Does |
| --- | --- | --- | --- |
| `ci.yml` | pull requests, pushes to `master`, manual | none | typecheck (tsrs), unit tests, lint |
| `release-ios.yml` | a `v*` tag push, or manual | environment `release` | `scripts/ios/mac-build.sh` on `macos-latest`: expo prebuild, pods, archive, export, IPA checks; then the TestFlight upload (tag push, or manual with `upload_testflight`) |
| `release-android.yml` | a `v*` tag push, or manual | environment `release` | `scripts/build-apk.sh`: signed sideload APK, published as a GitHub Release (see Android below) |
| `ota.yml` | manual only | environment `release` (`EXPO_TOKEN`) | `scripts/ota.sh`: publishes a JS-only update to EAS Update, no store involved (see Over-the-air updates below) |

The same pipeline as JoyoFit (`docs/ci-release.md` there), cut down to one target: no widget extension, no HealthKit.

## Releasing

```bash
scripts/bump-version.sh patch --push    # or minor / major / an exact X.Y.Z
```

That commits `Version X.Y.Z`, tags `vX.Y.Z` and pushes; the tag push starts **Release iOS**. Approve the `release`
environment on the run page (Review deployments), or:

```bash
run=$(gh run list -R dzulfikar08/weloveourbaby-mobile -w release-ios.yml -L1 --json databaseId -q '.[0].databaseId')
env=$(gh api repos/dzulfikar08/weloveourbaby-mobile/actions/runs/$run/pending_deployments -q '.[0].environment.id')
gh api -X POST repos/dzulfikar08/weloveourbaby-mobile/actions/runs/$run/pending_deployments -F "environment_ids[]=$env" -f state=approved -f comment=ok
```

App Store Connect processes the build in 5 to 30 minutes; then it shows under TestFlight. Store uploads only run from the
tag of the app version (`scripts/check-release-version.sh`); a manual run without upload works from any ref and keeps
the IPA as an artifact.

## One-time setup

- **Bundle id** `com.joyodigitama.weloveourbaby` (team F6Q6UFUK69): registered through the App Store Connect API on
  2026-12-17, with the Push Notifications capability (expo-notifications signs `aps-environment`; the app only uses local
  notifications).
- **App Store Connect app record**: the API cannot create apps (`POST /v1/apps` is not allowed), so it is made once by
  hand: App Store Connect → Apps → + → New App → iOS, name `WeLoveOurBaby` (or another free name), primary language
  Indonesian, bundle id `com.joyodigitama.weloveourbaby`, SKU `weloveourbaby-ios`, full access. Until it exists the
  "Upload to TestFlight" step fails (the IPA artifact is still kept).
- **TestFlight**: add the build to an internal testing group (App Store Connect → TestFlight). Export compliance is
  answered in `app.json` (`usesNonExemptEncryption: false`).

## Secrets (environment `release`)

The same App Store Connect API key and Apple Distribution certificate as JoyoFit and JoyoArto. Environment secrets, so
no workflow on another branch can read them. Set with `gh secret set NAME --env release -R dzulfikar08/weloveourbaby-mobile`.

| Secret | Source |
| --- | --- |
| `ASC_KEY_BASE64` | base64 of `AuthKey_BUU2CPKLGM.p8` |
| `ASC_KEY_ID` | `BUU2CPKLGM` |
| `ASC_ISSUER_ID` | the team's issuer id |
| `IOS_DIST_CERT_P12_BASE64`, `IOS_DIST_CERT_PASSWORD` | `.p12` of the Apple Distribution identity in `~/.config/joyorogo-ios/distribution/{cert.der,key.pem}`, made with a random password (JoyoFit `docs/ci-release.md`, "iOS signing") |

`scripts/ios/asc-ci-profile.py` finds that certificate by serial and reuses or creates the App Store profile
`joyo-ci com.joyodigitama.weloveourbaby <cert id>`.

## Android (sideload APK)

`.github/workflows/release-android.yml` builds a signed APK on `ubuntu-latest` and publishes it as a
GitHub Release (a prerelease named `android-<version>-<versionCode>` for manual runs, the tag's release
for `v*` tags). Run it from Actions -> "Release Android", then approve the `release` environment.

Secrets in the `release` environment: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

The keystore is not in this repo. Android only installs an update signed with the same key, so losing
it means uninstalling the app (and its data) to install a new build. Keep a copy of the encrypted
backup and its passphrase somewhere other than the build machine.

Local build: put the keystore in `keystore/` (gitignored) and run `scripts/build-apk.sh`.

## Over-the-air updates (EAS Update)

JS and asset fixes reach installed phones without a new build: `scripts/ota.sh "message"` locally, or Actions -> "OTA
update" -> Run workflow (approve the `release` environment). Hosting is EAS Update (free plan, project
`@dzulfikar08/weloveourbaby`), the binaries are still built by the scripts above. Secret: `EXPO_TOKEN` in the `release`
environment (a personal access token of the Expo account, also kept in `~/.config/weloveourbaby/expo-token`).

`runtimeVersion` is the `fingerprint` policy: a hash of the native side, embedded in every binary. A commit that changes it
(any `app.json` edit including `version`, a native dependency, a config plugin, `package.json` scripts) needs a new IPA/APK
first; `scripts/bump-version.sh` therefore starts a new runtime with every release. Both build scripts print the runtimeVersion
the binary really embeds (step summary of the run): publish with `scripts/ota.sh --runtime-version <that>` when it differs
from `scripts/ota.sh --runtime`. Everything else (how a phone picks an update up, rollback, store policy, signing):
`docs/ota.md`.
