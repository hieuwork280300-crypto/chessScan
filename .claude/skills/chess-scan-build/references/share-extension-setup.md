# Share-extension (D6) — scan a screenshot shared from another app

**Status:** deferred to the **dev-build phase** (do it in the SAME pass as real RevenueCat — both
need a custom dev/standalone build and CANNOT run in Expo Go). Do NOT add the config plugin below
while the team is still testing in Expo Go: an unresolved config plugin breaks Expo Go startup
(this already happened once with `expo-sharing` on SDK 54).

## Why this feature
This is the #1 reason people install ChessVision.ai: from Chess.com / Lichess / Messenger you tap
Share → "Chess Scan" and the screenshot flows straight into the position scan. Pure table-stakes
for a position scanner. Everything downstream (recognition → confirm → review → Lichess) already
exists; we only need to feed an incoming image URI into the existing flow.

## One-time setup (dev build only)

1. Install the receiver module:
   ```sh
   npx expo install expo-share-intent
   ```
2. Add the plugin + declare the image share intents in `app.json`:
   ```jsonc
   {
     "expo": {
       "plugins": [
         // …existing plugins…
         ["expo-share-intent", { "iosActivationRules": { "NSExtensionActivationSupportsImageWithMaxCount": 1 } }]
       ],
       "ios":     { "infoPlist": { "CFBundleURLTypes": [{ "CFBundleURLSchemes": ["chessscan"] }] } },
       "android": { "intentFilters": [
         { "action": "SEND", "category": ["DEFAULT"], "data": [{ "mimeType": "image/*" }] }
       ] }
     }
   }
   ```
3. `npx expo prebuild` → build a dev client (`eas build --profile development`) and test by sharing a
   board screenshot from another app. (Expo Go will still work for everything else but will NOT
   receive shares — that's expected.)

## Receiver code (ready to paste — wires into the EXISTING scan flow)

Create `src/lib/shareIntent.ts`. Guarded require mirrors `lib/purchases.ts`, so even if this file
ships before the module is installed it is a harmless no-op (won't crash Expo Go):

```ts
// Routes an image shared from another app into the position-scan flow. No-op until
// expo-share-intent is installed in a dev build (Expo Go can't receive shares).
import { useEffect } from 'react';
import { router } from 'expo-router';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let useShareIntentHook: any = null;
try { useShareIntentHook = require('expo-share-intent').useShareIntent; } catch { /* Expo Go */ }

export function useIncomingShare(entitled: boolean): void {
  // Always call the hook unconditionally if present (rules-of-hooks); fall back to a stub.
  const stub = { hasShareIntent: false, shareIntent: null as any, resetShareIntent: () => {} };
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentHook ? useShareIntentHook() : stub;

  useEffect(() => {
    if (!hasShareIntent) return;
    const uri: string | undefined = shareIntent?.files?.[0]?.path ?? shareIntent?.files?.[0]?.uri;
    resetShareIntent();
    if (!uri) return;
    // Charge-first gate still applies: unentitled → paywall, entitled → straight into recognition.
    if (!entitled) { router.push({ pathname: '/onboarding/paywall', params: { gate: '1' } }); return; }
    router.push({ pathname: '/camera', params: { mode: 'board', sharedUri: uri } });
  }, [hasShareIntent, shareIntent, resetShareIntent, entitled]);
}
```

Then two tiny wires:

- **`src/app/_layout.tsx`** (root): call the hook once so shares are caught from any screen.
  ```tsx
  import { useIncomingShare } from '@/lib/shareIntent';
  import { useApp } from '@/lib/AppContext';
  // inside the layout component, under <AppProvider>:
  function ShareCatcher() { const { entitled } = useApp(); useIncomingShare(entitled); return null; }
  // render <ShareCatcher /> inside the provider tree
  ```
- **`src/app/camera.tsx`**: when `sharedUri` is present, skip the live camera and recognize it
  directly. Read it alongside `mode`:
  ```tsx
  const { mode, sharedUri } = useLocalSearchParams<{ mode?: string; sharedUri?: string }>();
  useEffect(() => { if (sharedUri) recognizeAndGo(sharedUri); }, [sharedUri]);
  ```

That's the whole feature — recognition, confirm, sanity-check, review and "Open in Lichess" are
already built, so a shared screenshot lands in the same pipeline as a camera capture.

## Test checklist (dev build)
- [ ] Share a Chess.com board screenshot → app opens on Confirm Position with the read board.
- [ ] Unentitled user sharing → hits the paywall first (gate holds).
- [ ] Android SEND + iOS share sheet both list "Chess Scan".
