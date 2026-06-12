// Paywall — monetization step (free-trial → auto-renew). Premium, trust-building layout.
// Purchases are STUBBED (lib/purchases) for Expo Go; swap to RevenueCat on a dev build.

import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Icon } from '@/components/Icon';
import { C, sub } from '@/constants/colors';
import { useApp } from '@/lib/AppContext';
import type { TFn } from '@/lib/i18n';
import { PLANS, DEFAULT_PLAN_ID, startTrial, restorePurchases, type Plan } from '@/lib/purchases';
import { setOnboardingDone } from '@/lib/storage';
import { TERMS_URL, PRIVACY_URL } from '@/constants/links';

const BENEFIT_KEYS = ['pw.benefit1', 'pw.benefit2', 'pw.benefit3', 'pw.benefit4'];

function PlanCard({ plan, selected, onPress, dark, t }: { plan: Plan; selected: boolean; onPress: () => void; dark: boolean; t: TFn }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        position: 'relative', borderRadius: 18, borderWidth: 2, padding: 16,
        borderColor: selected ? C.sage : dark ? '#2A2D31' : '#ECE6DC',
        backgroundColor: selected ? (dark ? '#1b241f' : '#EEF3EF') : dark ? '#1E2024' : '#FFFFFF',
      }}>
      {plan.ribbonKey && (
        <View style={{ position: 'absolute', top: -10, left: 16, backgroundColor: C.sage, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, shadowColor: C.sage, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }}>
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' }}>{t(plan.ribbonKey)}</Text>
        </View>
      )}
      <View className="flex-row items-center gap-3">
        {/* radio */}
        <View
          className="items-center justify-center"
          style={{ width: 24, height: 24, borderRadius: 12, ...(selected ? { backgroundColor: C.sage } : { borderWidth: 2, borderColor: dark ? '#3a3d42' : '#D2C9B8' }) }}>
          {selected && <Icon name="check" size={14} strokeWidth={3} color={C.white} />}
        </View>
        {/* left: title + price */}
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-ink dark:text-ink-d" style={{ fontSize: 16, fontWeight: '700' }}>{t(plan.titleKey)}</Text>
            {plan.trialKey && (
              <View className="bg-sage/12 dark:bg-sage/20" style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 }}>
                <Text style={{ color: C.sage, fontSize: 10, fontWeight: '800', letterSpacing: 0.3, textTransform: 'uppercase' }}>{t(plan.trialKey)}</Text>
              </View>
            )}
          </View>
          <View className="flex-row items-baseline mt-0.5" style={{ gap: 5, flexWrap: 'wrap' }}>
            {plan.then && <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13 }}>{t('pw.then')}</Text>}
            <Text className="text-ink dark:text-ink-d" style={{ fontSize: 16, fontWeight: '700' }}>{plan.price}</Text>
            <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13 }}>{t(plan.perKey)}</Text>
            {plan.oldPrice && <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13, textDecorationLine: 'line-through' }}>{plan.oldPrice}</Text>}
          </View>
        </View>
        {/* right: per-month + savings */}
        {(plan.sub || plan.saveKey) && (
          <View className="items-end">
            {plan.sub && (
              <Text className="text-ink dark:text-ink-d" style={{ fontSize: 13, fontWeight: '600' }}>
                {plan.sub}
                {plan.subPerKey && <Text className="text-sub dark:text-sub-d" style={{ fontWeight: '400' }}>{t(plan.subPerKey)}</Text>}
              </Text>
            )}
            {plan.saveKey && <Text style={{ color: C.sage, fontSize: 11, fontWeight: '700', marginTop: 2 }}>{t(plan.saveKey)}</Text>}
          </View>
        )}
      </View>
    </Pressable>
  );
}

export default function Paywall() {
  const { dark, t, toast, refreshEntitlement } = useApp();
  // `gate=1` means the paywall was opened as a feature lock from inside the app (not onboarding).
  const { gate } = useLocalSearchParams<{ gate?: string }>();
  const isGate = gate === '1';
  const [planId, setPlanId] = useState(DEFAULT_PLAN_ID);
  const [busy, setBusy] = useState(false);

  // Leave the paywall after a SUCCESSFUL purchase/restore — entitlement is refreshed first.
  async function finishEntitled() {
    await refreshEntitlement();
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    router.replace('/home');
  }
  // Dismiss without paying (the required escape hatch). The app stays locked: every Pro action
  // re-opens this paywall, so "charge-first" holds without a dead-end hard wall (App Store safe).
  async function dismiss() {
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    router.replace('/home');
  }
  async function purchase() {
    if (busy) return;
    setBusy(true);
    try {
      if (await startTrial(planId)) await finishEntitled();
    } catch {
      toast(t('pw.storeError'));
    } finally { setBusy(false); }
  }
  async function restore() {
    if (busy) return;
    setBusy(true);
    try {
      if (await restorePurchases()) await finishEntitled();
    } catch {
      toast(t('pw.storeError'));
    } finally { setBusy(false); }
  }

  const annual = planId === 'annual';
  const cta = annual ? t('pw.ctaTrial') : t('pw.ctaContinue');

  return (
    <Screen>
      <View className="flex-row justify-end px-3 pt-1">
        <Pressable onPress={dismiss} className="w-10 h-10 items-center justify-center rounded-full active:bg-black/5 dark:active:bg-white/10">
          <Icon name="x" size={20} color={sub(dark)} />
        </Pressable>
      </View>

      <ScrollView className="flex-1 px-6" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
        {/* hero + title */}
        <View className="items-center mt-1">
          <View className="items-center justify-center" style={{ width: 72, height: 72, borderRadius: 22, backgroundColor: C.sage, shadowColor: C.sage, shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}>
            <Text style={{ fontSize: 42, color: '#fff', marginTop: -2 }}>♛</Text>
          </View>
        </View>
        <Text className="text-center text-ink dark:text-ink-d mt-4" style={{ fontSize: 27, lineHeight: 31, fontWeight: '800' }}>
          {t('pw.title')}
        </Text>

        {/* benefits checklist */}
        <View className="mt-6" style={{ gap: 14 }}>
          {BENEFIT_KEYS.map((k) => (
            <View key={k} className="flex-row items-start gap-3">
              <View className="items-center justify-center bg-sage/12 dark:bg-sage/20" style={{ width: 24, height: 24, borderRadius: 12, marginTop: 1 }}>
                <Icon name="check" size={15} strokeWidth={2.5} color={C.sage} />
              </View>
              <Text className="flex-1 text-ink dark:text-ink-d" style={{ fontSize: 15, lineHeight: 20, paddingTop: 1 }}>{t(k)}</Text>
            </View>
          ))}
        </View>

        {/* plans */}
        <View className="mt-6" style={{ gap: 12 }}>
          {PLANS.map((p) => <PlanCard key={p.id} plan={p} selected={planId === p.id} onPress={() => setPlanId(p.id)} dark={dark} t={t} />)}
        </View>
      </ScrollView>

      {/* CTA + footer */}
      <View className="px-6 pt-2 pb-6">
        <Text className="text-center text-sub dark:text-sub-d mb-2.5" style={{ fontSize: 12.5 }}>{t('pw.reassure')}</Text>
        <Pressable
          onPress={purchase} disabled={busy}
          className="w-full flex-row items-center justify-center gap-2"
          style={{ minHeight: 56, borderRadius: 18, backgroundColor: C.sage, shadowColor: C.sage, shadowOpacity: 0.34, shadowRadius: 22, shadowOffset: { width: 0, height: 8 }, elevation: 6, opacity: busy ? 0.8 : 1 }}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{cta}</Text>}
        </Pressable>
        <Text className="text-center text-sub dark:text-sub-d mt-2.5" style={{ fontSize: 10.5, lineHeight: 15 }}>
          {t(annual ? 'pw.disclosureAnnual' : 'pw.disclosureWeekly')}
        </Text>

        <View className="flex-row items-center justify-center mt-2" style={{ gap: 8 }}>
          <Pressable onPress={restore} hitSlop={10} className="px-1 py-1"><Text className="text-sage" style={{ fontSize: 12, fontWeight: '500' }}>{t('pw.restore')}</Text></Pressable>
          <Text className="text-sub dark:text-sub-d" style={{ fontSize: 12 }}>·</Text>
          <Pressable onPress={() => Linking.openURL(TERMS_URL)} hitSlop={10} className="px-1 py-1"><Text className="text-sage" style={{ fontSize: 12, fontWeight: '500' }}>{t('pw.terms')}</Text></Pressable>
          <Text className="text-sub dark:text-sub-d" style={{ fontSize: 12 }}>·</Text>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} hitSlop={10} className="px-1 py-1"><Text className="text-sage" style={{ fontSize: 12, fontWeight: '500' }}>{t('pw.privacy')}</Text></Pressable>
        </View>
      </View>
    </Screen>
  );
}
