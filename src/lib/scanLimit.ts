// Per-tier daily scan limit. Each scan is a paid Gemini API call, so each plan grants an HONEST,
// clearly-shown number of scans per day (Casual 20 / Pro & Yearly 50 — see lib/purchases). This is the
// real, advertised limit (never marketed as "unlimited"), counted locally per calendar day, reset daily.

import { loadScanUsage, saveScanUsage, loadTier } from '@/lib/storage';
import { TIER_SCANS } from '@/lib/purchases';

// Entitled but tier unknown (e.g. a restore on a new device, or a FREE_ACCESS tester) → grant the top
// tier's allowance. Generous and safe; billing/entitlement is decided elsewhere, this only caps cost.
const DEFAULT_LIMIT = 50;

// DEV ONLY: force a tiny daily allowance to test the limit / out-of-scans UI without burning real
// scans (set EXPO_PUBLIC_SCAN_LIMIT=1 in .env, then restart Metro with `-c`). `__DEV__` is false in
// release builds, so this can NEVER ship a reduced limit.
const DEV_LIMIT = __DEV__ && process.env.EXPO_PUBLIC_SCAN_LIMIT
  ? Math.max(1, parseInt(process.env.EXPO_PUBLIC_SCAN_LIMIT, 10) || 1)
  : null;

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export class ScanLimitError extends Error {
  canUpgrade: boolean;
  constructor(canUpgrade = false) {
    super('Daily scan limit reached');
    this.name = 'ScanLimitError';
    this.canUpgrade = canUpgrade;
  }
}

async function limitForTier(): Promise<{ limit: number; canUpgrade: boolean }> {
  if (DEV_LIMIT != null) return { limit: DEV_LIMIT, canUpgrade: true }; // dev override → also test the upgrade branch
  const tier = await loadTier();
  const limit = (tier && TIER_SCANS[tier]) || DEFAULT_LIMIT;
  return { limit, canUpgrade: tier === 'casual' }; // only the lower tier has a higher one to move to
}

// How many scans have been recorded TODAY (0 if the stored record is from another day / missing /
// malformed — never throws).
async function usedToday(): Promise<number> {
  const raw = await loadScanUsage();
  if (raw && typeof raw === 'object') {
    const v = raw as { date?: unknown; count?: unknown };
    if (v.date === todayKey() && typeof v.count === 'number' && v.count > 0) return v.count;
  }
  return 0;
}

export async function scansLeftToday(): Promise<number> {
  const { limit } = await limitForTier();
  return Math.max(0, limit - (await usedToday()));
}

// Gate state for a scan attempt: whether it's allowed, and whether an upgrade would grant more/day.
export async function checkScan(): Promise<{ ok: boolean; canUpgrade: boolean }> {
  const { limit, canUpgrade } = await limitForTier();
  return { ok: (await usedToday()) < limit, canUpgrade };
}

export async function canScan(): Promise<boolean> {
  return (await checkScan()).ok;
}

// Count one real (non-mock) scan against today's allowance.
export async function recordScan(): Promise<void> {
  await saveScanUsage({ date: todayKey(), count: (await usedToday()) + 1 });
}

// Snapshot for the Settings usage meter: how many of today's allowance is used, and how long until it
// resets. The count is keyed by local calendar day, so it resets at the next local midnight.
export async function scanUsageSummary(): Promise<{ used: number; limit: number; left: number; resetsInMs: number }> {
  const { limit } = await limitForTier();
  const used = await usedToday();
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return { used, limit, left: Math.max(0, limit - used), resetsInMs: nextMidnight.getTime() - now.getTime() };
}
