// AsyncStorage wrapper — typed getters/setters. No screen touches AsyncStorage directly.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Lang, SavedGame, UserProfile } from '@/types/chess';
import type { CrashRecord } from '@/lib/crashLog';

const KEYS = {
  lang: 'cs-language',
  profile: 'cs-profile',
  dark: 'cs-dark',
  onboarding: 'cs-onboarding-done',
  games: 'cs-saved-games',
  subscribed: 'cs-subscribed',
  quiz: 'cs-quiz',
  crash: 'cs-last-crash',
  sound: 'cs-sound',
  scanUsage: 'cs-scan-usage',
  tier: 'cs-tier',
  subStartedAt: 'cs-sub-started',
  review: 'cs-review-meta',
} as const;

// In-app rating prompt state. `saves` counts successful game saves (a positive engagement
// signal); `prompted` flips true once we've asked, so we never nag the same user twice.
export type ReviewMeta = { saves: number; prompted: boolean };
const DEFAULT_REVIEW_META: ReviewMeta = { saves: 0, prompted: false };

export const DEFAULT_PROFILE: UserProfile = { displayName: '' };

async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const s = await AsyncStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}
// Returns true on success, false if the write failed (e.g. storage full) so callers can surface it.
async function setJSON(key: string, value: unknown): Promise<boolean> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// ── Language ──
export async function loadLang(): Promise<Lang> {
  try {
    const v = await AsyncStorage.getItem(KEYS.lang);
    return v === 'vi' ? 'vi' : 'en';
  } catch {
    return 'en';
  }
}
export const saveLang = (l: Lang) => AsyncStorage.setItem(KEYS.lang, l).catch(() => {});

// ── Dark mode ──
export async function loadDark(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEYS.dark)) === '1';
  } catch {
    return false;
  }
}
export const saveDark = (d: boolean) => AsyncStorage.setItem(KEYS.dark, d ? '1' : '0').catch(() => {});

// Move sounds — ON by default (Lichess-like); '0' = explicitly muted.
export async function loadSound(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEYS.sound)) !== '0';
  } catch { return true; }
}
export const saveSound = (on: boolean) => AsyncStorage.setItem(KEYS.sound, on ? '1' : '0').catch(() => {});

// ── Profile ──
export async function loadProfile(): Promise<UserProfile> {
  const p = await getJSON<unknown>(KEYS.profile, {});
  // Guard the spread: a non-object stored value (corruption) must not produce a malformed profile.
  const safe = p && typeof p === 'object' && !Array.isArray(p) ? (p as Partial<UserProfile>) : {};
  return { ...DEFAULT_PROFILE, ...safe };
}
export const saveProfile = (p: UserProfile) => setJSON(KEYS.profile, p);

// ── Onboarding flag ──
export async function loadOnboardingDone(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEYS.onboarding)) === '1';
  } catch {
    return false;
  }
}
export const setOnboardingDone = () => AsyncStorage.setItem(KEYS.onboarding, '1').catch(() => {});

// ── Saved games ──
// Valid-but-wrong-shape JSON (a corrupt/partial write, or a legacy value) parses fine and would
// then crash every games.map / unshift — taking down the Home AND Saved grids on every launch.
// Normalize at the boundary: only return well-formed records, never a non-array.
export async function loadGames(): Promise<SavedGame[]> {
  const raw = await getJSON<unknown>(KEYS.games, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (g): g is SavedGame => !!g && typeof g === 'object' && typeof (g as { id?: unknown }).id === 'string',
  );
}
export const saveGames = (g: SavedGame[]) => setJSON(KEYS.games, g);

// ── Subscription (stub now; backed by RevenueCat later) ──
export async function loadSubscribed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEYS.subscribed)) === '1';
  } catch {
    return false;
  }
}
export const setSubscribed = (v: boolean) => AsyncStorage.setItem(KEYS.subscribed, v ? '1' : '0').catch(() => {});

// ── Onboarding quiz answers (kept for later personalization) ──
export async function loadQuiz(): Promise<Record<string, string>> {
  const q = await getJSON<unknown>(KEYS.quiz, {});
  return q && typeof q === 'object' && !Array.isArray(q) ? (q as Record<string, string>) : {};
}
export const saveQuiz = (a: Record<string, string>) => setJSON(KEYS.quiz, a);

// ── Daily scan usage (fair-use cap; validated in lib/scanLimit) ──
export const loadScanUsage = () => getJSON<unknown>(KEYS.scanUsage, null);
export const saveScanUsage = (u: { date: string; count: number }) => setJSON(KEYS.scanUsage, u);

// ── Purchased plan tier ('casual' | 'pro') — drives the per-tier daily scan limit ──
export async function loadTier(): Promise<string | null> {
  try { return (await AsyncStorage.getItem(KEYS.tier)) || null; } catch { return null; }
}
export const saveTier = (id: string) => AsyncStorage.setItem(KEYS.tier, id).catch(() => {});

// ── Subscription start (epoch ms) — set when the user starts a trial/sub. Used by the stub/dev path of
// subscriptionDaysLeft to count down from the plan's billing period (real builds use RC's expiry). ──
export const saveSubStartedAt = (ms: number) => AsyncStorage.setItem(KEYS.subStartedAt, String(ms)).catch(() => {});
export async function loadSubStartedAt(): Promise<number | null> {
  try { const v = await AsyncStorage.getItem(KEYS.subStartedAt); const n = v ? parseInt(v, 10) : NaN; return Number.isFinite(n) ? n : null; }
  catch { return null; }
}

// ── In-app rating prompt state (see lib/rating) ──
export async function loadReviewMeta(): Promise<ReviewMeta> {
  const m = await getJSON<unknown>(KEYS.review, {});
  const safe = m && typeof m === 'object' && !Array.isArray(m) ? (m as Partial<ReviewMeta>) : {};
  return { ...DEFAULT_REVIEW_META, ...safe };
}
export const saveReviewMeta = (m: ReviewMeta) => setJSON(KEYS.review, m);

// ── Last crash (written by the global error handler; surfaced + cleared on next launch) ──
export const saveLastCrash = (c: CrashRecord) => setJSON(KEYS.crash, c);
export const loadLastCrash = () => getJSON<CrashRecord | null>(KEYS.crash, null);
export const clearLastCrash = () => AsyncStorage.removeItem(KEYS.crash).catch(() => {});
