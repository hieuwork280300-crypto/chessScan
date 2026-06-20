// Hidden fair-use cap on Gemini scans per calendar day. Every scan hits the paid recognition API, so
// this bounds the cost from a rare heavy/abusive user WITHOUT exposing a "tier" to normal users — set
// generously so a few scans a day never come close. Counted locally (AsyncStorage), resets each day.
//
// 20/day sits comfortably under the per-subscriber break-even even at the conservative ~120đ/scan
// cost estimate, while a real user (≈2–5 scans/day) never notices it.

import { loadScanUsage, saveScanUsage } from '@/lib/storage';

export const MAX_SCANS_PER_DAY = 20;

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export class ScanLimitError extends Error {
  constructor() {
    super('Daily scan limit reached');
    this.name = 'ScanLimitError';
  }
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
  return Math.max(0, MAX_SCANS_PER_DAY - (await usedToday()));
}

export async function canScan(): Promise<boolean> {
  return (await usedToday()) < MAX_SCANS_PER_DAY;
}

// Count one real (non-mock) scan against today's allowance.
export async function recordScan(): Promise<void> {
  await saveScanUsage({ date: todayKey(), count: (await usedToday()) + 1 });
}
