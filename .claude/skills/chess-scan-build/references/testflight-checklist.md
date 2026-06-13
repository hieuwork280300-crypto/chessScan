# TestFlight checklist — first external test build

TestFlight is a **release build** (`__DEV__` is false), so several Expo-Go conveniences are gone.
This is what's already wired in code vs what you (the owner) still must do.

## ✅ Already done in code
- iOS camera + photo-library permission strings (app.json plugins).
- `ITSAppUsesNonExemptEncryption: false` → skips the export-compliance question every submit.
- Removed the unused `react-native-document-scanner-plugin` (dead native dep + a redundant camera
  permission). **Run `npm install` once** so the lockfile matches before building.
- A dedicated **`testflight` EAS profile** that grants Pro to testers via `EXPO_PUBLIC_FREE_ACCESS=1`
  (a release build with no RevenueCat would otherwise BLOCK every tester at the paywall).
- "Open in Lichess" restored on the Review screen (header icon).

## 🔴 You MUST do before the build

1. **Provide env vars to EAS** (cloud builds don't see your gitignored `.env`):
   ```sh
   eas env:create --environment production --name EXPO_PUBLIC_GEMINI_API_KEY --value "<your key>" --visibility secret
   eas env:create --environment production --name EXPO_PUBLIC_FREE_ACCESS --value "1" --visibility plaintext
   ```
   (The `testflight` profile also sets FREE_ACCESS in eas.json, but the Gemini key must come from
   EAS env — never commit it.)

2. **Restrict the Gemini key** (it ships *inside* the app binary and can be extracted):
   In Google Cloud Console → the API key → set an **iOS app restriction** (bundle id
   `com.chessscan.app`) + a **quota cap**. This is a stopgap; the real fix is a backend proxy (v2).

3. **Real Terms & Privacy URLs** — replace the placeholders in `src/constants/links.ts`
   (`chess-scan.app/terms`, `/privacy`) with live pages. Apple's Beta App Review checks them.

4. **Apple side**: paid Apple Developer account → create the app record in App Store Connect with
   bundle id `com.chessscan.app`, fill the Privacy "Data collected" (you send photos to Google for
   processing → declare it), set the age rating.

## Build & submit
```sh
npm install                          # sync lockfile after the plugin removal
eas build --profile testflight --platform ios
eas submit  --profile production --platform ios   # uploads the build to App Store Connect
```
Then in App Store Connect → TestFlight → add external testers / a public link. External testing
needs a one-time **Beta App Review** (lighter than full review).

## ⚠️ Before the REAL public launch (not TestFlight)
- **Unset `EXPO_PUBLIC_FREE_ACCESS`** (build with the plain `production` profile) — otherwise the
  app ships free for everyone.
- Finish **RevenueCat + App Store Connect IAP** so the paywall actually charges — see
  [[chess-scan-build]] references/revenuecat-setup.md.
- Move the Gemini key behind a **backend proxy** so it isn't shippable in the binary.

## Known scope for this test round
- Recognition of real 3D wooden boards is model-limited (Gemini Flash) — testers should expect to
  fix the odd piece on Confirm (Start pos / Clear / palette / loupe). That's expected, not a bug.
- Share-extension (scan a screenshot shared from another app) is NOT in this build — see
  references/share-extension-setup.md (a later dev-build feature).
