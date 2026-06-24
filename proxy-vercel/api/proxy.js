// Vercel serverless proxy for Gemini — pinned to US (region iad1 in vercel.json) so Gemini never
// geo-blocks, unlike Cloudflare edge PoPs in Asia. No Smart-Placement double-hop, no geo-retries →
// one clean round trip = much faster than the Cloudflare stopgap.
//
// Mirrors worker/index.js exactly: X-App-Token gate + endpoint allowlist + server-side key injection.
// The Google key NEVER ships in the app — it lives only here as a Vercel env var.
//
// Env vars (Vercel dashboard → Settings → Environment Variables, or `vercel env add`):
//   GEMINI_KEY  — your Google Gemini API key
//   APP_TOKEN   — the shared token (same value as the app's EXPO_PUBLIC_APP_TOKEN)

export const config = { maxDuration: 60 }; // Gemini calls can run several seconds; don't cut them off.

const GEMINI = 'https://generativelanguage.googleapis.com';
// Only the one call the app makes — add a model here if the app ever escalates to a Pro model.
const ALLOWED = /^models\/gemini-3-flash-preview:generateContent$/;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  if (!process.env.APP_TOKEN || req.headers['x-app-token'] !== process.env.APP_TOKEN)
    return res.status(403).json({ error: 'forbidden' });

  const rest = Array.isArray(req.query.rest) ? req.query.rest.join('/') : (req.query.rest || '');
  if (!ALLOWED.test(rest)) return res.status(403).json({ error: 'endpoint not allowed' });
  if (!process.env.GEMINI_KEY) return res.status(500).json({ error: 'proxy not configured' });

  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  const r = await fetch(`${GEMINI}/v1beta/${rest}?key=${process.env.GEMINI_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  res.status(r.status).setHeader('content-type', 'application/json').send(await r.text());
}
