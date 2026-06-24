# ChessCopilot — Gemini proxy (Vercel, US-pinned)

Replaces `../worker` (Cloudflare). Cloudflare runs the Worker in an Asia PoP that Gemini geo-blocks;
Smart Placement only fixed ~80% and added a slow Asia↔US double-hop + retries. This Vercel function is
pinned to **US (`iad1`)** → Gemini always accepts, no retries, one clean round trip = much faster.

Same security as the worker: `X-App-Token` gate + endpoint allowlist + server-side key injection. The
Google key never ships in the app.

## Deploy (from THIS folder)
```bash
cd proxy-vercel
npm i -g vercel
vercel login
vercel                      # link/create the project (accept defaults)
vercel env add GEMINI_KEY production    # paste your (rotated) Google Gemini key
vercel env add APP_TOKEN  production    # paste the SAME token as the app's EXPO_PUBLIC_APP_TOKEN
vercel --prod              # prints the live URL: https://<project>.vercel.app
```

## Test (replace URL + token)
```bash
curl -sS -i -X POST "https://<project>.vercel.app/v1beta/models/gemini-3-flash-preview:generateContent" \
  -H "x-app-token: <token>" -H "content-type: application/json" \
  -d '{"contents":[{"parts":[{"text":"reply ok"}]}]}'
# HTTP 200 + candidates → working (no "User location" error, every time).
```

## Point the app at it
Update the EAS production env var to the Vercel URL (was the Cloudflare one):
```bash
eas env:update production --variable-name EXPO_PUBLIC_GEMINI_PROXY_URL \
  --value "https://<project>.vercel.app" --visibility plaintext --non-interactive
```
`EXPO_PUBLIC_APP_TOKEN` stays the same (must match `APP_TOKEN` above). Rebuild to pick it up.

Once verified, the `GEO_MAX_RETRIES` retry stopgap in `src/lib/recognition.ts` is no longer needed
(US host never geo-blocks) — safe to remove, or leave as a harmless safety net.
