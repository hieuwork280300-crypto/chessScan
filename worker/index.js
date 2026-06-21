// Cloudflare Worker — Gemini proxy for Chess Scan.
//
// PURPOSE: keep the Gemini API key OFF the device. The app sends the image to THIS worker (with a
// shared X-App-Token); the worker injects the real key (a Cloudflare secret) and forwards to Google,
// then passes the response back. The .ipa never contains the Google key, so it can't be extracted to
// burn your quota — and this single choke point can be rate-limited / rotated without an app update.
//
// Secrets (set once, NEVER committed):
//   wrangler secret put GEMINI_KEY   — your Google Gemini API key
//   wrangler secret put APP_TOKEN    — a random shared token the app sends (also in the app .env)
//
// Locked down on purpose: only POST, only the exact model + generateContent the app uses, only with
// the right token. Everything else is rejected before it ever reaches Google.

const ALLOWED = /^\/v1beta\/models\/gemini-3-flash-preview:generateContent$/;
const GEMINI = 'https://generativelanguage.googleapis.com';

function deny(status, msg) {
  return new Response(JSON.stringify({ error: msg }), { status, headers: { 'content-type': 'application/json' } });
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return deny(405, 'method not allowed');

    // 1) Shared-token gate. Not a cryptographic wall (the token ships in the app too), but it blocks
    //    casual abuse, is rate-limitable, and rotates without shipping a new key. Add Firebase App
    //    Check (DeviceCheck / Play Integrity) here for a real wall.
    if (!env.APP_TOKEN || request.headers.get('x-app-token') !== env.APP_TOKEN) return deny(403, 'forbidden');

    // 2) Endpoint allowlist — this proxy can ONLY make the one Gemini call the app makes, nothing else.
    const path = new URL(request.url).pathname;
    if (!ALLOWED.test(path)) return deny(403, 'endpoint not allowed');

    if (!env.GEMINI_KEY) return deny(500, 'proxy not configured');

    // 3) Forward to Google with the key injected server-side. Buffer the JSON body (the image rides
    //    inline as base64; a few MB is well within limits).
    const body = await request.text();
    const upstream = await fetch(`${GEMINI}${path}?key=${env.GEMINI_KEY}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    // Pass status + body straight through; the app already parses Gemini's JSON shape.
    return new Response(upstream.body, { status: upstream.status, headers: { 'content-type': 'application/json' } });
  },
};
