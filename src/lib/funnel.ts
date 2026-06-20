// funnel.ts — shared helpers for the onboarding activation funnel.

// "Launch offer" countdown shown on the paywall. It counts down to the END OF THE CURRENT LOCAL DAY,
// so it always renders a clean HH:MM:SS (matching the design) and is honest real-time — everyone sees
// the same end-of-day, and it refreshes each day rather than being a per-session fake number.
//
// OWNER: if you'd rather run a single fixed promo deadline (e.g. one week after launch), set
// FIXED_DEADLINE_MS to that instant and return it from `deadline()` instead of endOfToday.
// (A multi-day fixed deadline will show a "Nd HH:MM:SS" form — fine, just less tidy than HH:MM:SS.)
function deadlineMs(nowMs: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 0).getTime();
}

export function launchCountdown(nowMs: number): string {
  const secs = Math.max(0, Math.floor((deadlineMs(nowMs) - nowMs) / 1000));
  const d = Math.floor(secs / 86400);
  const h = String(Math.floor((secs % 86400) / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return d > 0 ? `${d}d ${h}:${m}:${s}` : `${h}:${m}:${s}`;
}
