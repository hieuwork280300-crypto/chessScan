// Per-tier daily scan limit. Each scan is a paid Gemini API call, so each plan grants an HONEST,
// clearly-shown number of scans per day (Casual 15 / Pro 50 — see lib/purchases). This is the real,
// advertised limit (never marketed as "unlimited"), counted locally per calendar day and reset daily.

import { loadScanUsage, saveScanUsage, loadTier } from '@/lib/storage';
import { TIER_SCANS } from '@/lib/purchases';

// Entitled but tier unknown (e.g. a restore on a new device, or a FREE_ACCESS tester) → grant the top
// tier's allowance. Generous and safe; billing/entitlement is decided elsewhere, this only caps cost.
const DEFAULT_LIMIT = 50;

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
