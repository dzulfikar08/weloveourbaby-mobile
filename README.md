# WeLoveOurBaby (mobile)

A phone app for the days after a birth: it keeps track of the mother's and the baby's medicines, reminds you when a dose is due, and answers questions like "what should she take now?".

- **Photo of the label → medicine.** Take a photo of the pharmacy label (or pick several from the gallery). An AI reads the medicine, who it's for (mother or baby), the dose, how often, "sesudah makan" / "jika nyeri" / "dikunyah" / "habiskan", and how many were dispensed. You check it before saving.
- **Reminders.** Local notifications for every dose, grouped per person ("Mama: Dexketoprofen + Disflatyl"), with "Taken" and "In 10 minutes" buttons. A counted course (10 antibiotic capsules) stops reminding when it runs out.
- **Alternating painkillers ("gantian").** Mark one medicine as taken in turns with another and its times sit halfway between the other's: dexketoprofen 00:00/08:00/16:00, paracetamol 04:00/12:00/20:00.
- **Last dose.** Took it before installing the app? Enter the time and the plan continues from there.
- **Ask.** A chat that knows the plan and the dose log: which dose is due, what to do after a missed dose, C-section recovery and newborn tips, and when to call the doctor.
- **Private by design.** Everything is stored on the phone (SQLite). The AI uses your own API key (OpenRouter, OpenAI, Anthropic, Gemini or any OpenAI-compatible endpoint), kept in the Keychain/Keystore; the phone calls the provider directly. There is no WeLoveOurBaby server.

Indonesian first, English included. Not a medical device: it helps you follow what the doctor and the label say.

Part of [WeLoveOurBaby](https://weloveourbaby.com). Built on the app shell of [JoyoFit](https://github.com/dzulfikar08/joyofit) (theme, components, i18n, AI adapters, iOS CI).

## Develop

```bash
bun install
bunx expo run:ios        # or run:android; needs a development build (native modules)
bun run typecheck        # tsrs
TZ=Asia/Jakarta bun test ./src/
bun run lint
```

Code map:

| Path | What |
| --- | --- |
| `src/app/` | Screens (Expo Router): `(tabs)/index` today, `(tabs)/meds`, `(tabs)/chat`, `(tabs)/settings`, `med/[id]` editor, `scan`, `settings/ai`, `settings/people` |
| `src/features/meds/` | Data model, SQLite repo, schedule maths (`schedule.ts`, unit tested), notifications, label scan prompt, chat context |
| `src/features/ai/` | Provider adapters (OpenAI-compatible and Anthropic, with images), key vault, settings |
| `src/components/`, `src/theme/`, `src/i18n/` | From JoyoFit |
| `scripts/ios/` | iOS build on a GitHub macOS runner |

## Release (iOS, TestFlight)

Builds run on GitHub-hosted macOS runners, free for a public repo. See [docs/ci-release.md](docs/ci-release.md).

```bash
scripts/bump-version.sh patch --push    # tags vX.Y.Z; the tag push starts "Release iOS" and uploads to TestFlight
```

## License

AGPL-3.0-or-later. See [LICENSE](LICENSE).
