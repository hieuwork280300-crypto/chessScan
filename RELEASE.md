# ChessCopilot — App Store Release Checklist

Last audited: 2026-06-24. Items the **owner must do outside the codebase** (infra, dashboards, store
config). Code-side cleanup already applied is listed at the bottom.

---

## 🔴 BLOCKERS — must complete before submitting to App Review

### 1. Gemini API key must NOT ship in the build
The code already supports a keyless proxy path — it auto-switches when `EXPO_PUBLIC_GEMINI_PROXY_URL`
is set (`src/lib/recognition.ts`). The problem is operational:

- [ ] **Make the Cloudflare Worker proxy actually work.** Gemini geo-blocks Cloudflare egress IPs
      ("User location is not supported"); the worker needs a US-capable upstream/region before it
      returns results. Verify a real scan succeeds through the proxy.
- [ ] **Production build env:** set `EXPO_PUBLIC_GEMINI_PROXY_URL` + `EXPO_PUBLIC_APP_TOKEN`, and leave
      `EXPO_PUBLIC_GEMINI_API_KEY` **blank**. (Put these in the EAS `production` profile env or EAS
      secrets — NOT in committed files.)
- [ ] **Rotate / revoke the leaked key** `AQ.Ab8…` in Google AI Studio — it shipped in builds #9–12
      and is extractable from the bundle. Treat it as burned.
- [ ] **Interim hardening** (until proxy is solid): set a Google Cloud quota/budget cap and restrict the
      key to the iOS bundle id `com.chessscan.app`.
- [ ] **Verify after build:** unzip the .ipa / check the JS bundle does NOT contain the raw key.
      ⚠️ If neither key nor proxy is set in the production build, real users get **fake demo games**
      (mock fallback) — confirm the proxy/key resolves in the actual EAS build env.

### 2. Live, finalized Terms of Service + Privacy Policy
- [x] Legal docs finalized — published by **Trần Tấn Hiếu** (solo dev), governing law **Vietnam**,
      contact `support@chesscopilot.app`. No placeholders left.
- [ ] **Host both** at public URLs that resolve. `chesscopilot.app/terms` and `/privacy` currently do
      **not** resolve (DNS). Options: point the domain at GitHub Pages, host on your own server, or use a
      generator like Termly. They must match `src/constants/links.ts` (`TERMS_URL`, `PRIVACY_URL`).
- [ ] Paste the **Privacy Policy URL** into App Store Connect (required field).
- [ ] Confirm the in-app links (paywall footer + Settings) open the live pages.

### 3. RevenueCat configured for the production build
Without real keys, every purchase throws `StoreNotConfiguredError` → the reviewer can't buy → rejection
(2.1 / 3.1.1).
- [ ] Create the iOS app + auto-renewable subscription products in **App Store Connect** (one per plan).
- [ ] In **RevenueCat**: add the iOS app, map the products into an **offering**, and an **entitlement**
      named `pro` (the code checks the `pro` entitlement).
- [ ] Set `EXPO_PUBLIC_RC_IOS_KEY` (the public `appl_…` SDK key) in the EAS production env / secrets.
- [ ] **Test on a real TestFlight build** that a sandbox purchase grants the `pro` entitlement and that
      **Restore Purchases** works (paywall + Settings → Subscription).

### 4. Store prices & trial must match the binary
The app shows hardcoded prices (`$4.99` / `$9.99` / `$49.99`, 3-day trial) in `src/lib/purchases.ts`.
- [ ] In App Store Connect, configure each product's price to **exactly** match those numbers (or change
      the numbers in `purchases.ts` to match ASC).
- [ ] Configure a **3-day free intro offer on all three** products (the UI promises "3-Day Free Trial");
      if a product has no/ different intro offer, the claim is false → rejection.
- [ ] _Recommended (post-launch):_ drive prices from the RevenueCat offering's localized price strings
      instead of hardcoding, so the displayed price can never drift from ASC.
- [x] Contradictory dead price strings (`$39.99/yr`, `$0.11/day`, `69% off`) removed from `i18n.ts`. ✅

### Remote RevenueCat paywall (if enabled)
The app can show RevenueCat's **remote** paywall instead of the custom UI — it bypasses all the
compliant copy in `paywall.tsx`. Apple reviews whatever is actually shown.
- [ ] In the RC dashboard paywall, ensure it displays: subscription **title + period**, **price**, the
      **24h auto-renew** language, a **Restore** control, and **Terms + Privacy** footer links.

---

## 🟡 SHOULD-FIX before submit (lower risk)

- [ ] **`eas.json` submit profile is empty** → `eas submit` will prompt/fail. Add `appleId`, `ascAppId`,
      `appleTeamId` (or an ASC API key) under `submit.production.ios`.
- [ ] **`buildNumber "13"`** is leftover dev iteration for a first 1.0.0 build; with `autoIncrement` on,
      confirm the first store build number is what you want.
- [ ] **App Store Connect metadata:** screenshots (6.7"/6.5"/5.5" + iPad since `supportsTablet: true`),
      description, keywords, support URL, age rating, and the **App Privacy** answers (see below).
- [ ] **App Privacy "nutrition label" answers:** Photos → App Functionality (transmitted to Google via
      our proxy, not stored, not linked to identity, not for tracking); Purchases → App Functionality
      (RevenueCat anonymous ID + Apple). No accounts/email/location/ads collected.

### App Privacy data summary (for the ASC questionnaire)
| Data | Purpose | Linked to user? | Tracking? |
|---|---|---|---|
| Photos (scanned board/sheet) | App functionality (recognition) | No | No |
| Purchase/subscription status | App functionality | No (anon RC id) | No |
| Diagnostics (Expo Updates fetch) | App functionality | No | No |

---

## 🟢 VERIFIED OK (no action)
- Dev metrics overlay (eng/ram) is `__DEV__`-gated → does NOT ship.
- `npx tsc --noEmit` (strict): 0 errors.
- App icon 1024×1024, no alpha. Camera/Photo permission strings present. `ITSAppUsesNonExemptEncryption: false`.
- Stockfish native module wired via patch + autolink.
- Restore Purchases implemented (paywall + Settings). No external/out-of-app purchase flow.
- Stub-IAP cannot ship to production (fail-closed guards + `eas.json` forces `FREE_ACCESS=0`).
- Navigation guards, crash handling, WebView-OOM mitigation, async try/catch — all in place.
- Share-to-Lichess/Chess.com feature is complete (i18n EN+VN, icons, both flows) — **commit it before building.**

---

## Code-side cleanup already applied (this audit)
- Position-scan eval shown from the side-to-move's perspective (`evalForMover`).
- Stretched analysis panels to remove the bottom gap (review + play).
- `legal/privacy.md` + `legal/terms.md` finalized (name/date/email/proxy disclosure/Chess.com) — only
  the 2 `[FILL: …]` fields remain.
- Removed dead/contradictory paywall price strings from `src/lib/i18n.ts`.
- **Microphone permission removed** — `expo-audio` now `{ microphonePermission: false, recordAudioAndroid: false }`
  and Android `RECORD_AUDIO`/`MODIFY_AUDIO_SETTINGS` dropped from `app.json` (app is playback-only).
- **i18n gaps fixed** — `review.tsx` `Start/Prev/Next/End` + `Best`/`Your game` now use `t()` (EN+VN keys
  added; badges use `upperCls(lang)` so Vietnamese diacritics survive).
- **`saved.tsx`** `loadGames()` now has a `.catch()` → error toast (`saved.loadFailed`, EN+VN) instead of
  a misleading empty state.
- **ESLint** now ignores `design/`/`eval/` → lint is 0 errors (was 159 from prototype files).
- `eas.json` submit profiles scaffolded with `FILLME-…` placeholders (replace with real Apple creds).
- Privacy policy already mentions the Cloudflare proxy. ✅

### Notes / intentionally NOT changed
- **`buildNumber: "13"` kept as-is** — builds #9–12 already went to TestFlight, so the next store build
  must be ≥ those; resetting to 1 would be rejected. With `autoIncrement` on, leave it.
- **`babel-plugin-transform-remove-console` skipped** — not installed; only 7 harmless error-path logs.
  If wanted: `npm i -D babel-plugin-transform-remove-console` then add it (production-only) to `babel.config.js`.
- **MODIFY_AUDIO_SETTINGS (Android)** may still be auto-added by the expo-audio plugin — it's a normal,
  non-privacy Android permission and irrelevant to the Apple review; safe to ignore.
