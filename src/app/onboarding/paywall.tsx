// Paywall — HONEST scan plans (Casual 20/day, Pro 50/day monthly, Yearly 50/day), each with its daily
// allowance shown up front (never "unlimited"). Hero, full Pro feature list, "how the trial works" and the
// tier cards. Purchases via lib/purchases (stub in Expo Go). Logic (gate / entitlement / onboarding
// done) preserved.

import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Icon, type IconName } from '@/components/Icon';
import { C, sub as subColor } from '@/constants/colors';
import { useApp } from '@/lib/AppContext';
import { upperCls, type TFn } from '@/lib/i18n';
import type { Lang } from '@/types/chess';
import { PLANS, DEFAULT_PLAN_ID, startTrial, restorePurchases, presentRemotePaywall, REMOTE_PAYWALL_ENABLED, type Plan } from '@/lib/purchases';
import { setOnboardingDone } from '@/lib/storage';

const BENEFITS = ['pw.benefit1', 'pw.benefit2', 'pw.benefit3', 'pw.benefit4', 'pw.benefit5', 'pw.benefit6'];
const TRIAL: { icon: IconName; tKey: string; dKey: string }[] = [
  { icon: 'unlock', tKey: 'pw.t1t', dKey: 'pw.t1' },
  { icon: 'bell', tKey: 'pw.t2t', dKey: 'pw.t2' },
  { icon: 'star', tKey: 'pw.t3t', dKey: 'pw.t3' },
];

function PlanCard({ plan, selected, onPress, t, lang }: { plan: Plan; selected: boolean; onPress: () => void; t: TFn; lang: Lang }) {
  return (
    <Pressable onPress={onPress}
      className={'relative rounded-[18px] p-4 border-2 ' +
        (selected ? 'border-sage bg-[#EEF3EF] dark:bg-[#1b241f]' : 'border-line dark:border-line-d bg-card dark:bg-card-d')}
      style={selected ? { shadowColor: C.sage, shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 6 } } : undefined}>
      {plan.ribbonKey && (
        <View className="absolute -top-2.5 right-4 bg-sage px-2 py-0.5 rounded-full" style={{ shadowColor: C.sage, shadowOpacity: 0.4, shadowRadius: 8 }}>
          <Text className={'text-white text-[10px] font-bold ' + upperCls(lang)} style={{ letterSpacing: 0.4 }}>{t(plan.ribbonKey)}</Text>
        </View>
      )}
      <View className="flex-row items-center gap-3">
        <View className={'w-6 h-6 rounded-full items-center justify-center ' + (selected ? 'bg-sage' : 'border-2 border-[#D2C9B8] dark:border-[#3a3d42]')}>
          {selected && <Icon name="check" size={14} strokeWidth={3} color="#fff" />}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-[16px] font-bold text-ink dark:text-ink-d">{t(plan.titleKey)}</Text>
            {plan.trialKey && (
              <View className="bg-sage/12 dark:bg-sage/20 px-1.5 py-0.5 rounded">
                <Text className={'text-[9.5px] font-bold text-sage ' + upperCls(lang)} style={{ letterSpacing: 0.3 }}>{t(plan.trialKey)}</Text>
              </View>
            )}
          </View>
          {/* the honest differentiator — shown clearly, never "unlimited" */}
          <Text className="mt-1 text-[14px] font-semibold text-sage">{t('pw.scansPerDay', { n: plan.scansPerDay })}</Text>
          <View className="mt-0.5 flex-row items-baseline gap-1.5">
            {plan.then && <Text className="text-[12.5px] text-sub dark:text-sub-d">{t('pw.then')}</Text>}
            <Text className="text-[15px] font-bold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{plan.price}</Text>
            <Text className="text-[12.5px] text-sub dark:text-sub-d">{t(plan.perKey)}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export default function Paywall() {
  const { dark, t, toast, refreshEntitlement, lang } = useApp();
  // `gate=1` means the paywall was opened as a feature lock from inside the app (not onboarding).
  const { gate } = useLocalSearchParams<{ gate?: string }>();
  const isGate = gate === '1';
  const [planId, setPlanId] = useState(DEFAULT_PLAN_ID);
  const [busy, setBusy] = useState(false);
  // When a real RC-configured build can show the REMOTE paywall, start "undecided" and present it; if it
  // can't (Expo Go / no keys / no dashboard paywall yet / dev unlock) we render the custom UI below.
  const [remoteDecided, setRemoteDecided] = useState(!REMOTE_PAYWALL_ENABLED);
  const selected = PLANS.find((p) => p.id === planId) ?? PLANS[0];

  // Onboarding finished: clear the onboarding screens still sitting at the bottom of the stack so HOME
  // becomes the stack root. Otherwise a later router.dismissAll() (e.g. the review screen's Home button)
  // pops all the way back to onboarding instead of landing on home.
  function exitToHome() {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/home');
  }

  async function finishEntitled() {
    await refreshEntitlement();
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    exitToHome();
  }
  async function dismiss() {
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    exitToHome();
  }
  async function purchase() {
    if (busy) return;
    setBusy(true);
    try { if (await startTrial(planId)) await finishEntitled(); }
    catch { toast(t('pw.storeError')); }
    finally { setBusy(false); }
  }
  async function restore() {
    if (busy) return;
    setBusy(true);
    try { if (await restorePurchases()) await finishEntitled(); }
    catch { toast(t('pw.storeError')); }
    finally { setBusy(false); }
  }

  // Present RevenueCat's remote paywall (dashboard-designed → updatable without an app update). On the
  // result: entitled → finish; dismissed → close; not available → fall through to the custom UI below.
  useEffect(() => {
    if (!REMOTE_PAYWALL_ENABLED) return;
    let cancelled = false;
    (async () => {
      const { available, entitled } = await presentRemotePaywall();
      if (cancelled) return;
      if (!available) { setRemoteDecided(true); return; }
      if (entitled) await finishEntitled(); else await dismiss();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const titleLines = t('pw.title').split('\n');

  // The native RC paywall covers the screen while it's presenting — show a neutral loader instead of
  // flashing the custom UI behind it. (Only hit when REMOTE_PAYWALL_ENABLED; else remoteDecided=true.)
  if (!remoteDecided) {
    return (
      <Screen edges={{ top: true, bottom: true }}>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={C.sage} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={{ top: true, bottom: true }}>
      <View className="flex-row justify-end px-3 pt-1">
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.back')} onPress={dismiss}
          className="w-10 h-10 items-center justify-center rounded-full active:bg-black/5 dark:active:bg-white/10">
          <Icon name="x" size={20} color={subColor(dark)} />
        </Pressable>
      </View>

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="px-6 pb-3">
        {/* hero */}
        <View className="items-center">
          <View className="items-center justify-center">
            <View pointerEvents="none" style={{ position: 'absolute', width: 150, height: 150, borderRadius: 75, backgroundColor: C.sage, opacity: 0.18 }} />
            <View className="w-[68px] h-[68px] rounded-[20px] bg-sage items-center justify-center"
              style={{ shadowColor: C.sage, shadowOpacity: 0.34, shadowRadius: 22, shadowOffset: { width: 0, height: 8 } }}>
              <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 46, height: 46 }} contentFit="contain" />
            </View>
          </View>
          <Text className="mt-4 text-[26px] font-bold text-center text-ink dark:text-ink-d" style={{ lineHeight: 30, letterSpacing: -0.3 }}>
            {titleLines.join('\n')}
          </Text>
          <Text className="mt-2 text-[14px] text-center text-sub dark:text-sub-d">{t('pw.subtitle')}</Text>
          <View className="mt-3 flex-row items-center gap-1.5 rounded-full bg-sage/12 dark:bg-sage/20 px-3 py-1">
            <Icon name="sparkles" size={14} color={C.sage} />
            <Text className="text-[12.5px] font-semibold text-sage">{t('pw.poweredBy')}</Text>
          </View>
        </View>

        {/* everything you get (features — the per-day scan count is on the plan cards) */}
        <View className="mt-6 rounded-[18px] p-4 bg-card dark:bg-card-d border border-line dark:border-line-d">
          <Text className="text-[14px] font-bold mb-3 text-ink dark:text-ink-d">{t('pw.included')}</Text>
          <View className="gap-2.5">
            {BENEFITS.map((b) => (
              <View key={b} className="flex-row items-start gap-3">
                <View className="w-[22px] h-[22px] rounded-full bg-sage/12 dark:bg-sage/20 items-center justify-center" style={{ marginTop: 1 }}>
                  <Icon name="check" size={14} strokeWidth={2.5} color={C.sage} />
                </View>
                <Text className="flex-1 text-[14.5px] text-ink dark:text-ink-d" style={{ lineHeight: 19 }}>{t(b)}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* tiers — placed BEFORE the trial explainer so the prices are seen first (the timeline below
            is guidance, not the offer). Daily scan allowance shown on each card. */}
        <Text className="mt-6 mb-3 text-[14px] font-bold text-ink dark:text-ink-d">{t('pw.choosePlan')}</Text>
        <View className="gap-3">
          {PLANS.map((p) => (
            <PlanCard key={p.id} plan={p} selected={planId === p.id} onPress={() => setPlanId(p.id)} t={t} lang={lang} />
          ))}
        </View>

        {/* how the trial works — UNDER the plans (it's a how-to, so it follows the priced options) */}
        <View className="mt-6 rounded-[18px] p-4 bg-card dark:bg-card-d border border-line dark:border-line-d">
          <Text className="text-[14px] font-bold mb-3 text-ink dark:text-ink-d">{t('pw.trialTitle')}</Text>
          <View className="relative pl-1">
            <View pointerEvents="none" style={{ position: 'absolute', left: 16, top: 12, bottom: 12, width: 2, backgroundColor: C.sage, opacity: 0.25 }} />
            {TRIAL.map((s, i) => (
              <View key={s.tKey} className={'flex-row items-start gap-3.5 ' + (i < 2 ? 'pb-4' : '')}>
                <View className="w-[34px] h-[34px] rounded-full bg-sage items-center justify-center"
                  style={{ shadowColor: C.sage, shadowOpacity: 0.32, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }}>
                  <Icon name={s.icon} size={16} strokeWidth={2} color="#fff" />
                </View>
                <View className="pt-0.5 flex-1">
                  <Text className="text-[14px] font-semibold text-ink dark:text-ink-d">{t(s.tKey)}</Text>
                  <Text className="text-[13px] mt-0.5 text-sub dark:text-sub-d" style={{ lineHeight: 18 }}>{t(s.dKey)}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* CTA + footer */}
      <View className="px-6 pt-3 border-t border-line dark:border-line-d pb-2">
        <View className="flex-row items-center justify-center gap-1.5 mb-2.5">
          <Icon name="check" size={14} strokeWidth={2.5} color={C.sage} />
          <Text className="text-[12.5px] font-medium text-ink dark:text-ink-d">{t('pw.reassure')}</Text>
        </View>
        <Pressable onPress={purchase} disabled={busy} className="w-full flex-row items-center justify-center rounded-[18px] bg-sage active:opacity-90"
          style={{ height: 56, opacity: busy ? 0.85 : 1, shadowColor: C.sage, shadowOpacity: 0.34, shadowRadius: 22, shadowOffset: { width: 0, height: 10 } }}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text className="text-white text-[17px] font-bold">{t('pw.ctaTrial')}</Text>}
        </Pressable>
        <Text className="text-center text-[10px] mt-2.5 text-sub dark:text-sub-d" style={{ lineHeight: 14 }}>
          {t('pw.disc', { price: selected.price + t(selected.perKey) })}
        </Text>
        <View className="flex-row items-center justify-center mt-2 gap-2">
          <Pressable onPress={restore} hitSlop={10} className="px-1 py-1"><Text className="text-sage text-[12px] font-medium">{t('pw.restore')}</Text></Pressable>
          <Text className="text-sub dark:text-sub-d text-[12px]">·</Text>
          <Pressable onPress={() => router.push('/legal/terms')} hitSlop={10} className="px-1 py-1"><Text className="text-sage text-[12px] font-medium">{t('pw.terms')}</Text></Pressable>
          <Text className="text-sub dark:text-sub-d text-[12px]">·</Text>
          <Pressable onPress={() => router.push('/legal/privacy')} hitSlop={10} className="px-1 py-1"><Text className="text-sage text-[12px] font-medium">{t('pw.privacy')}</Text></Pressable>
        </View>
      </View>
    </Screen>
  );
}
