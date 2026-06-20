// funnel.ts — shared helpers for the onboarding activation funnel.

// A FIXED launch-offer deadline. The paywall countdown ticks toward THIS instant — it is NOT reset
// per session, so the urgency is real, not a dark pattern. OWNER: set this to your actual
// public-launch / promo end date before release. Once it passes, the countdown shows 00:00:00 and
// the offer copy is harmless (the price logic doesn't depend on it).
export const LAUNCH_DEADLINE_MS = Date.UTC(2026, 6, 15, 16, 0, 0); // 2026-07-15 16:00 UTC — EDIT ME

// Format the remaining time to the launch deadline as a ticking countdown. Shows a day prefix while
// the deadline is more than a day out (honest for a real multi-day offer), then HH:MM:SS.
export function launchCountdown(nowMs: number): string {
  const secs = Math.max(0, Math.floor((LAUNCH_DEADLINE_MS - nowMs) / 1000));
  const d = Math.floor(secs / 86400);
  const h = String(Math.floor((secs % 86400) / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return d > 0 ? `${d}d ${h}:${m}:${s}` : `${h}:${m}:${s}`;
}
