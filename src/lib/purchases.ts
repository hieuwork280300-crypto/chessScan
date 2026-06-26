// IAP via RevenueCat — real on a dev/prod build with API keys, STUB in Expo Go (so the
// onboarding funnel still runs without a native build). The rest of the app calls this
// interface only and never touches RevenueCat directly.
//
// Real path activates when ALL of these are true:
//   • running in a dev/standalone build (not Expo Go), and
//   • EXPO_PUBLIC_RC_IOS_KEY / EXPO_PUBLIC_RC_ANDROID_KEY are set.
// Otherwise it falls back to the AsyncStorage stub (marks subscribed locally).

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { loadSubscribed, setSubscribed, saveTier, saveSubStartedAt, loadSubStartedAt, loadTier } from '@/lib/storage';

// RevenueCat entitlement id (configure this in the RevenueCat dashboard).
const ENTITLEMENT_ID = 'pro';

const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';
const RC_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY,
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY,
});

// Conditionally load the native SDK; never imported in Expo Go (would throw).
// reason: native module is absent in Expo Go, so it must be required lazily.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let Purchases: any = null;
if (!IS_EXPO_GO) {
  try {
    Purchases = require('react-native-purchases').default;
  } catch {
    Purchases = null;
  }
}

// RevenueCat's REMOTE paywall UI — designed in the RC dashboard and updatable without an app update.
// Native module too: absent in Expo Go and in any build made before it was added, so lazy-require it
// (a missing module must never throw at import). `PAYWALL_RESULT` is the enum presentPaywall() returns.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let RCUI: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let PAYWALL_RESULT: any = null;
if (!IS_EXPO_GO) {
  try {
    const mod = require('react-native-purchases-ui');
    RCUI = mod.default ?? mod;
    PAYWALL_RESULT = mod.PAYWALL_RESULT ?? null;
  } catch {
    RCUI = null;
  }
}

let configured = false;
async function ensureConfigured(): Promise<boolean> {
  if (IS_EXPO_GO || !Purchases || !RC_KEY) return false;
  if (!configured) {
    Purchases.configure({ apiKey: RC_KEY });
    configured = true;
  }
  return true;
}

export const REAL_IAP_AVAILABLE = !IS_EXPO_GO && !!RC_KEY;

// The local AsyncStorage stub is ONLY allowed in Expo Go (so the funnel is testable without a
// native build). In ANY real build (dev/standalone) the stub is DISABLED: if RevenueCat keys are
// missing we fail CLOSED (nobody is entitled, purchases error) instead of silently granting Pro
// to everyone — which would happen if the owner shipped without configuring RevenueCat.
const STUB_ALLOWED = IS_EXPO_GO;

// DEV ONLY: unlock Pro while testing so the paywall doesn't gate scans. `__DEV__` is false in
// production/release builds, so this can NEVER ship unlocked. To test the real paywall / locked
// flow inside a dev build, set EXPO_PUBLIC_FORCE_PAYWALL=1 in .env and restart Metro with `-c`.
const DEV_UNLOCK = __DEV__ && process.env.EXPO_PUBLIC_FORCE_PAYWALL !== '1';

// The EAS release channel this build was made on ('testflight' | 'production' | …). expo-updates
// exposes it; it's empty in Expo Go / unconfigured builds. Read defensively so a missing module
// never throws at import.
function releaseChannel(): string {
  try {
    return (require('expo-updates') as { channel?: string | null }).channel ?? '';
  } catch {
    return '';
  }
}

// TEST BUILDS (e.g. TestFlight): a release build has DEV_UNLOCK=false, so without a configured
// RevenueCat the paywall would BLOCK every tester (purchases throw). Set EXPO_PUBLIC_FREE_ACCESS=1
// in the build's env to grant Pro so external testers can actually use the app.
//
// SAFETY: FREE_ACCESS is HARD-DISABLED on the 'production' channel. The testflight and production EAS
// profiles share one server-side environment, so the var can leak into a real App Store build — this
// guard (plus the explicit EXPO_PUBLIC_FREE_ACCESS:"0" override on eas.json's production profile)
// makes it IMPOSSIBLE for the store build to ship the paywall unlocked, regardless of env.
const FREE_ACCESS = process.env.EXPO_PUBLIC_FREE_ACCESS === '1' && releaseChannel() !== 'production';
const GRANT_ACCESS = DEV_UNLOCK || FREE_ACCESS;

export class StoreNotConfiguredError extends Error {
  constructor() {
    super('In-app purchases are not configured. Set EXPO_PUBLIC_RC_* keys and use a dev/prod build.');
    this.name = 'StoreNotConfiguredError';
  }
}

// Label fields are i18n keys (translated in the paywall); price fields are literals shown as-is.
export interface Plan {
  id: string;
  titleKey: string; // i18n key for the plan name
  scansPerDay: number; // honest, clearly-shown daily scan allowance for this tier
  price: string; // headline price, e.g. '$9.99'
  perKey: string; // i18n key for the price unit, e.g. 'pw.perMonth'
  trialDays?: number;
  then?: boolean; // prefix the price with "then" (shown after a free trial)
  ribbonKey?: string; // i18n key for the corner ribbon, e.g. 'pw.bestValue'
  trialKey?: string; // i18n key for the inline trial badge
}

// Tiers are differentiated by an HONEST, clearly-stated daily scan allowance (never marketed as
// "unlimited" — every scan is a paid API call, so the limit is real and shown up front). The numbers
// are generous enough that a normal club player (a few scans/day) never hits them. Yearly is Pro's
// allowance billed annually — the best-value option. Display fallback; real prices come from
// RevenueCat offerings on a dev/prod build.
export const PLANS: Plan[] = [
  { id: 'casual', titleKey: 'pw.casual', scansPerDay: 20, then: true, price: '$4.99', perKey: 'pw.perMonth', trialKey: 'pw.freeTrial', trialDays: 3 },
  { id: 'pro', titleKey: 'pw.pro', scansPerDay: 50, then: true, price: '$9.99', perKey: 'pw.perMonth', trialKey: 'pw.freeTrial', trialDays: 3 },
  { id: 'yearly', titleKey: 'pw.yearly', scansPerDay: 50, then: true, price: '$49.99', perKey: 'pw.perYear', ribbonKey: 'pw.bestValue', trialKey: 'pw.freeTrial', trialDays: 3 },
];

// Pre-select the best-value annual plan (lowest effective monthly price; carries the ribbon).
export const DEFAULT_PLAN_ID = 'yearly';
// Tier id → daily scan allowance. Single source of truth shared with lib/scanLimit. yearly == pro.
export const TIER_SCANS: Record<string, number> = { casual: 20, pro: 50, yearly: 50 };

// The i18n title-key of the user's CURRENT plan (Casual / Pro / Yearly), derived from the stored tier —
// so "My Plan" shows the plan they actually bought, not a generic "Pro". null when no tier is recorded.
export async function currentPlanTitleKey(): Promise<string | null> {
  const tier = await loadTier();
  return PLANS.find((p) => p.id === tier)?.titleKey ?? null;
}

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hasPro(customerInfo: any): boolean {
  return !!customerInfo?.entitlements?.active?.[ENTITLEMENT_ID];
}

// Best-effort: map a restored active subscription back to a tier so lib/scanLimit applies the right
// daily cap. Without this a restored Casual subscriber gets Pro's allowance (saveTier only ran on a
// fresh purchase). Relies on the RevenueCat product identifiers carrying the tier name; if it can't
// tell, it leaves the generous default in place.
function saveTierFromCustomerInfo(customerInfo: unknown): void {
  try {
    const ci = customerInfo as {
      entitlements?: { active?: Record<string, { productIdentifier?: string }> };
      activeSubscriptions?: string[];
    };
    const prod = ci?.entitlements?.active?.[ENTITLEMENT_ID]?.productIdentifier;
    const blob = [prod, ...(ci?.activeSubscriptions ?? [])].filter(Boolean).join(' ').toLowerCase();
    if (blob.includes('casual')) saveTier('casual');
    else if (blob.includes('year') || blob.includes('annual')) saveTier('yearly');
    else if (blob.includes('pro')) saveTier('pro');
  } catch { /* leave the default tier */ }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function packageForPlan(planId: string): Promise<any | null> {
  const offerings = await Purchases.getOfferings();
  const offering = offerings?.current;
  if (!offering) return null;
  // Owner: name the RevenueCat packages 'casual' and 'pro' (or matching product identifiers).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pkgs: any[] = offering.availablePackages ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return pkgs.find((p: any) => p.identifier === planId) ?? pkgs[0] ?? null;
}

// Returns true if the user ends up entitled (purchased / already had it).
export async function startTrial(planId: string): Promise<boolean> {
  if (GRANT_ACCESS) { await setSubscribed(true); saveTier(planId); saveSubStartedAt(Date.now()); return true; }
  if (!(await ensureConfigured())) {
    if (!STUB_ALLOWED) throw new StoreNotConfiguredError(); // real build w/o keys → fail loudly
    await delay(900); // Expo Go stub: simulate the StoreKit sheet
    await setSubscribed(true);
    saveTier(planId);
    saveSubStartedAt(Date.now());
    return true;
  }
  try {
    const pkg = await packageForPlan(planId);
    if (!pkg) return false;
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    const ok = hasPro(customerInfo);
    if (ok) { saveTier(planId); saveSubStartedAt(Date.now()); }
    return ok;
  } catch (e) {
    // user cancelled the StoreKit sheet → not an error to surface
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((e as any)?.userCancelled) return false;
    throw e;
  }
}

export async function restorePurchases(): Promise<boolean> {
  if (GRANT_ACCESS) return true;
  if (!(await ensureConfigured())) {
    if (!STUB_ALLOWED) throw new StoreNotConfiguredError();
    await delay(700);
    return loadSubscribed();
  }
  const customerInfo = await Purchases.restorePurchases();
  const ok = hasPro(customerInfo);
  if (ok) saveTierFromCustomerInfo(customerInfo); // map restored product → tier so the daily cap is right
  return ok;
}

export async function isSubscribed(): Promise<boolean> {
  if (GRANT_ACCESS) return true;
  if (!(await ensureConfigured())) {
    // Expo Go: read the local stub flag. Real build w/o keys: fail closed (not entitled).
    return STUB_ALLOWED ? loadSubscribed() : false;
  }
  try {
    const customerInfo = await Purchases.getCustomerInfo();
    return hasPro(customerInfo);
  } catch {
    return false;
  }
}

// Days until the active subscription's current period ends (renews/expires), from RevenueCat's
// expirationDate. Returns null when there's no dated entitlement: lifetime, not configured, or — in
// dev-unlock / free-access — no real purchase. DEV: set EXPO_PUBLIC_FAKE_SUB_DAYS=N in .env to preview
// the countdown on the simulator without a real subscription (no effect in release — __DEV__ is false).
export async function subscriptionDaysLeft(): Promise<number | null> {
  // Real, configured build (not a dev/free-access grant): trust RevenueCat's expiration date.
  if (!GRANT_ACCESS && (await ensureConfigured())) {
    try {
      const ci = await Purchases.getCustomerInfo();
      const iso = ci?.entitlements?.active?.[ENTITLEMENT_ID]?.expirationDate as string | null | undefined;
      if (!iso) return null; // lifetime / unknown → no countdown
      const ms = new Date(iso).getTime() - Date.now();
      return ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
    } catch { return null; }
  }
  // Stub / dev (Expo Go, FREE_ACCESS, dev-unlock): no RC period, so count down from the locally-recorded
  // subscription start + the plan's billing period (monthly tiers 30d, yearly 365d) — so "subscribed 1
  // month" reads ~30 days, not a fixed number. Only when actually subscribed; default the start to now
  // the first time we look so an already-entitled tester still sees a sensible countdown.
  if (!(await isSubscribed())) return null;
  let startedAt = await loadSubStartedAt();
  if (startedAt == null) { startedAt = Date.now(); saveSubStartedAt(startedAt); }
  const periodDays = (await loadTier()) === 'yearly' ? 365 : 30;
  const elapsed = Math.floor((Date.now() - startedAt) / 86_400_000);
  return Math.max(0, periodDays - elapsed);
}

// Whether to attempt the REMOTE RevenueCat paywall instead of the bundled custom one. We DISABLE it:
// the custom paywall (app/onboarding/paywall.tsx) is the intended, designed UI and still does real
// purchases via startTrial(). The remote paywall would otherwise show RevenueCat's bare default
// template (no paywall designed in the dashboard). To use a dashboard-designed paywall instead, restore
// the capability check: `REAL_IAP_AVAILABLE && !!RCUI && !GRANT_ACCESS`.
export const REMOTE_PAYWALL_ENABLED: boolean = false;

// Present RevenueCat's remote paywall (the dashboard-designed one). Returns:
//   available=false → it couldn't be shown (not configured, no offering/paywall designed yet, or it
//                     errored) → the caller MUST fall back to the custom paywall.tsx.
//   entitled        → did the user end up entitled after it closed (purchased / restored / already had it).
export async function presentRemotePaywall(): Promise<{ available: boolean; entitled: boolean }> {
  if (GRANT_ACCESS) return { available: false, entitled: true };
  if (!RCUI || !(await ensureConfigured())) return { available: false, entitled: false };
  try {
    const result = await RCUI.presentPaywall();
    // NOT_PRESENTED (no offering/paywall configured in the dashboard yet) or ERROR → fall back to custom.
    if (result === PAYWALL_RESULT?.NOT_PRESENTED || result === PAYWALL_RESULT?.ERROR) {
      return { available: false, entitled: false };
    }
    const entitled = await isSubscribed();
    if (entitled) {
      // Map the purchased product → tier so lib/scanLimit applies the right daily cap.
      try { saveTierFromCustomerInfo(await Purchases.getCustomerInfo()); } catch { /* keep default tier */ }
    }
    return { available: true, entitled };
  } catch {
    return { available: false, entitled: false };
  }
}
