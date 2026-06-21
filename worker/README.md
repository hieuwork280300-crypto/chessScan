# Chess Scan — Gemini proxy (Cloudflare Worker)

Keeps the Gemini API key **off the device**. The app calls this Worker; the Worker holds the key
(a Cloudflare secret) and forwards to Google. App side: `../src/lib/recognition.ts` (`USE_PROXY`).

```
App ──[image + X-App-Token, NO key]──► chess-scan-proxy.<you>.workers.dev ──[key server-side]──► Gemini
```

## One-time setup

1. Free Cloudflare account: https://dash.cloudflare.com/sign-up
2. From **this** folder (`worker/`):

   ```bash
   npx wrangler login                  # opens a browser to authorize your account
   npx wrangler secret put GEMINI_KEY  # paste your Google Gemini API key (input hidden)
   npx wrangler secret put APP_TOKEN   # paste a random token — generate with: openssl rand -hex 24
   npx wrangler deploy                 # prints the live URL: https://chess-scan-proxy.<you>.workers.dev
   ```

## Wire the app

Put the **same** APP_TOKEN + the deployed URL in the app's `.env` (and **remove the Google key**):

```
EXPO_PUBLIC_GEMINI_PROXY_URL=https://chess-scan-proxy.<you>.workers.dev
EXPO_PUBLIC_APP_TOKEN=<the same random token>
# EXPO_PUBLIC_GEMINI_API_KEY=   ← delete/leave blank for production so no key ships in the .ipa
```

When `EXPO_PUBLIC_GEMINI_PROXY_URL` is set the app calls the proxy (no key in requests). With it
blank it falls back to a direct keyed call — fine for quick local dev, never for a store build.

## Test it works

```bash
curl -s -X POST \
  "https://chess-scan-proxy.<you>.workers.dev/v1beta/models/gemini-3-flash-preview:generateContent" \
  -H "x-app-token: <token>" -H "content-type: application/json" \
  -d '{"contents":[{"parts":[{"text":"reply with the word ok"}]}]}'
# 200 + JSON candidates → working.   403 → token/endpoint wrong.
```

## Rotate / harden

- **Rotate the Google key** (do this before launch + if ever leaked): regenerate in Google Cloud →
  `wrangler secret put GEMINI_KEY` → `wrangler deploy`. **No app update needed.**
- **Rotate the app token**: `wrangler secret put APP_TOKEN` → update the app `.env` → ship app/OTA.
- **Rate limit**: add a Rate Limiting Rule on the Worker route in the Cloudflare dashboard (free tier).
- **Real wall** (later): Firebase App Check — iOS DeviceCheck / Android Play Integrity — and verify the
  attestation token in this Worker so only genuine installs of the app can call it.
