# Over-the-air JS updates (EAS Update)

Written 2026-12-18, the same setup as JoyoFit (`joyofit/docs/ota.md`). A JS or asset fix (screens, copy, logic) reaches
installed phones in minutes instead of waiting for a new IPA or APK. The binaries are still built by our own scripts
(`scripts/ios/mac-build.sh`, `scripts/build-apk.sh`, the `Release *` workflows). Only the update **hosting** is EAS:
EAS Update works with self-built binaries, no EAS Build is involved. Free plan, no infrastructure of our own.

| | |
| --- | --- |
| Library | `expo-updates` |
| Hosting | EAS Update, `https://u.expo.dev/615bfef3-d54b-462f-94a1-d539387e8e60` |
| EAS project | `@dzulfikar08/weloveourbaby`, id `615bfef3-d54b-462f-94a1-d539387e8e60` (`app.json`: `extra.eas.projectId`, `updates.url`, `owner`) |
| runtimeVersion | `{ "policy": "fingerprint" }` |
| Channels | `production` (every build: TestFlight, App Store, sideload APK: `updates.requestHeaders["expo-channel-name"]` in `app.json`). `preview` exists on EAS but no build listens to it |
| Publish | `scripts/ota.sh "<message>"` or the **OTA update** workflow |
| Signing | none: EAS Update code signing needs a paid EAS plan (see Signing) |

## How it works end to end

1. **Publish.** `scripts/ota.sh "message"` typechecks, runs the tests, does a release `expo export` per platform and
   uploads it with `eas update --channel production`. EAS stores the bundle and assets and points the `production`
   channel at it, for the runtimeVersion of that commit.
2. **A phone picks it up.** Every binary carries the update URL, the channel header and its own runtimeVersion
   (`file:fingerprint`, a hash of its native side, written into the binary at build time). On a cold start the app
   launches at once with the newest bundle it already has (embedded or downloaded), asks `u.expo.dev` for a newer one
   for that channel and runtimeVersion, and downloads it in the background (`checkAutomatically: ON_LOAD`,
   `fallbackToCacheTimeout: 0`: the launch never waits for the network).
3. **It runs.** The downloaded update is applied on the **next cold start**. When the download finishes the app shows the
   `UpdateBanner` ("Update ready to install", **Restart** reloads into it, **Later** hides it until the next launch).
   Settings can show `OtaSection`: status, channel, which bundle runs, runtime, **Check for updates**.
4. **Phones that are never cold-started** re-check when the app returns to the foreground, at most every 6 hours
   (`CHECK_THROTTLE_MS` in `src/features/updates/otaPolicy.ts`).
5. **Failure falls back to the embedded bundle.** A failed check or download changes nothing. A downloaded update that
   crashes on start is dropped by expo-updates' launch error recovery and the app runs the previous or embedded bundle.
   Off in dev clients and Expo Go (`Updates.isEnabled` false): the banner and the section render nothing there.

Code: `src/features/updates/` (`otaPolicy.ts` pure rules with tests, `useOtaUpdate.ts`, `UpdateBanner.tsx`,
`OtaSection.tsx`, `copy.ts` for the Indonesian and English text). Mounting: `<UpdateBanner />` once in
`src/app/_layout.tsx` (inside the theme and safe-area providers, after the `Stack`); `<OtaSection />` optionally on a
settings screen.

## When a new native build is needed: the runtimeVersion rule

`runtimeVersion` policy `fingerprint`: every binary embeds a hash of its native side and the update server only offers an
update published for **that** hash. An update can therefore never land on a binary with incompatible native code. A
mismatch is silent and safe: the app keeps running what it has (the server answers 204).

**Rule: a commit that changes the hash needs a new binary; a commit that leaves it alone can go over the air.** Check:
`scripts/ota.sh --runtime` prints the hash this commit resolves to (android and ios differ). If it equals the one the
installed binary carries, ship OTA; if not, build a new IPA/APK first.

In the hash (the full list is `fingerprintSources` of `bunx expo-updates runtimeversion:resolve --platform android`):

- the whole resolved Expo config of `app.json`, **including `version`, `ios.buildNumber`, permissions, plugin list,
  scheme, name and `updates`**;
- the source of the config plugins (`plugins/*.js`, those of the Expo packages), icon and splash images;
- every autolinked native package (a native dependency bump, add or removal);
- the `scripts` of `package.json`, and `.gitignore`.

Not in the hash: JS and TS source, JS-only dependencies, the generated `ios/` and `android/` folders, `versionCode`
(set at build time by `plugins/with-version-code.js`).

Consequences:

- `scripts/bump-version.sh` changes `version`, so **every release build gets a new runtimeVersion**; OTAs published after
  it reach only binaries built from that state. A phone on an older build keeps the old runtime and gets updates only if
  you publish for that runtime too (see below).
- Adding a package (a `package.json` `scripts` line, a native module), editing `app.json` or a plugin: new binary.
- Pure JS/asset commits: OTA.

### When the printed runtime does not match the installed one

`scripts/ota.sh --runtime` computes the fingerprint on a clean tree. The Gradle and Xcode builds compute it **while they
run**, and JoyoFit saw the two differ for the same sources (an update for the printed hash then reaches nobody). So the
build scripts read the value the binary really embeds and print it (`scripts/build-apk.sh`: from `assets/fingerprint` of
the APK; `scripts/ios/mac-build.sh`: from the app's `EXUpdates.bundle/fingerprint`), and add it to the run's step summary
(`Android runtimeVersion (OTA target)`, `iOS runtimeVersion (OTA target)`). If it differs from `--runtime`, a note says so.
Publish for the embedded value:

```
scripts/ota.sh --platform android --runtime-version <40 hex> "message"
```

or the OTA workflow's `runtime_version` input (one platform). Read it from the installed app when in doubt:
Android `unzip -p app.apk assets/fingerprint`; Settings with `OtaSection` shows its first 8 characters.

## What may ship over the air (store policy)

Only **JS and asset bug fixes and improvements** that leave the app doing what it was submitted to do: medicine
reminders from label photos and the AI chat.

- Apple: interpreted code may be downloaded as long as it does not change the app's primary purpose or add features
  inconsistent with what was reviewed (guidelines 3.3.1 and 4.7). The code runs in React Native's own JS engine.
- Sideload APK: no store policy applies, but the same rule keeps it simple.

Fine over the air: layout, copy, logic fixes, new screens built from what the app already does, images. **Not**: a new
primary purpose, new permissions or a new use of one (camera, photos, notifications), new data collection or sharing
(App Store privacy answers), new SDKs, native code. Our reading of the policies; read the current Apple text before a
gray-area change.

## Publish

```
scripts/ota.sh "Fix the dose list on small phones"      # production, android + ios
scripts/ota.sh --platform ios "Copy fix"                # one platform
scripts/ota.sh --runtime                                # runtimeVersion only
```

Per platform it prints one line: `android  channel=production  runtimeVersion=<hash>  group=<update group id>`. Android and
iOS are two update groups. Nothing goes to a store. A failing typecheck or test aborts before anything is exported.

From GitHub: Actions, **OTA update**, Run workflow (`message`, `channel`, `platform`, optional `runtime_version`). The job
is bound to the `release` environment (owner approval, branches `master` and `v*`) and uses its `EXPO_TOKEN` secret. The
group ids land in the job summary.

## Roll back

Instant, no store involved. Phones pick it up at their next check (next cold start or foreground re-check).

```
bunx eas-cli@25.1.1 update:rollback <group id> --non-interactive
```

The group must be the **latest** one of its channel and runtimeVersion (the id `ota.sh` just printed). Other options:

```
bunx eas-cli@25.1.1 update:roll-back-to-embedded --channel production --runtime-version <hash> --platform android
bunx eas-cli@25.1.1 update:republish --group <older group id>
bunx eas-cli@25.1.1 update:list --branch production
```

Or publish a corrected fix with `scripts/ota.sh`. Roll Android and iOS back separately.

## Native builds with expo-updates

Everything for it is in `app.json` (`updates`, `runtimeVersion`, `extra.eas`); expo prebuild writes it into the
`AndroidManifest.xml` (`expo.modules.updates.*`, `expo_runtime_version = file:fingerprint`) and `Expo.plist`
(`EXUpdatesURL`, `EXUpdatesRequestHeaders`, `EXUpdatesRuntimeVersion`). No extra plugin entry is needed (JoyoFit has none).
Updates are enabled in release builds; dev clients and Expo Go have `Updates.isEnabled` false.

- `scripts/build-apk.sh` fails when the APK has no `assets/fingerprint`, and prints the embedded runtimeVersion.
- `scripts/ios/mac-build.sh` step 6 fails when the IPA's `Expo.plist` lacks the EAS URL, `expo-updates` enabled or the
  `production` channel header, or when the fingerprint file is missing, and prints the embedded runtimeVersion.
- Both builds use channel `production`. To test on `preview`, build with a temporary `updates.requestHeaders` change in
  `app.json` (which also changes the runtimeVersion) and publish with `--channel preview`.

## Signing

EAS Update code signing (`codeSigningCertificate`, `eas update --private-key-path`) is **not enabled**: it needs the EAS
Production or Enterprise plan (JoyoFit saw "requires a subscription" on this free account, 2026-10-18). A binary that embeds
a certificate rejects unsigned updates, so config and plan must change together. Without it, trust rests on TLS to
`u.expo.dev` plus control of the Expo account and the `EXPO_TOKEN` secret: keep 2FA on the Expo account. To turn it on
after upgrading the plan, follow `joyofit/docs/ota.md` "Signing"; every binary built after that expects signed updates.

## Accounts and secrets

- Expo account `dzulfikar08`; project `weloveourbaby` created 2026-12-18 with `eas init`; channels (and same-named branches)
  `production` and `preview` created with `eas channel:create`.
- `EXPO_TOKEN`: secret of the GitHub environment `release` of `dzulfikar08/weloveourbaby-mobile` and
  `~/.config/weloveourbaby/expo-token` (mode 600). It is the same personal access token JoyoFit uses ("github-actions-ota",
  expo.dev, Account settings, Access tokens): it covers the whole account, so revoking it on that page cuts both repos. To give this repo its
  own, create a token there and `gh secret set EXPO_TOKEN --env release -R dzulfikar08/weloveourbaby-mobile`.

## Testing after the first OTA-enabled build

1. Install the build. With `OtaSection` on a settings screen: "Built into the app", channel `production`, an 8-character
   runtime. It must match the value the build printed (step summary) and, for a clean tree, `scripts/ota.sh --runtime`.
2. Publish a visible JS change: `scripts/ota.sh --platform <p> --runtime-version <embedded> "test"`. Cold start the app
   twice: the first start downloads (the banner appears when it finishes), the second runs it.
3. `bunx eas-cli@25.1.1 update:rollback <group> --non-interactive`, cold start twice: back to "Built into the app".
4. Airplane mode, cold start: the app starts normally.
