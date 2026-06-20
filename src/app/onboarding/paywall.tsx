// Paywall — redesigned: hero, launch-offer countdown (tied to a real fixed deadline), full Pro
// benefit list, "how the trial works" timeline, and two plans. Purchases via lib/purchases (stub in
// Expo Go). No fabricated social proof — only honest copy. Logic (gate / entitlement / onboarding
// done) preserved from the previous single-screen version.

import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Icon, type IconName } from '@/components/Icon';
import { C, sub as subColor } from '@/constants/colors';
import { useApp } from '@/lib/AppContext';
import type { TFn } from '@/lib/i18n';
import { PLANS, DEFAULT_PLAN_ID, startTrial, restorePurchases, type Plan } from '@/lib/purchases';
import { setOnboardingDone } from '@/lib/storage';
import { TERMS_URL, PRIVACY_URL } from '@/constants/links';
import { launchCountdown } from '@/lib/funnel';

const BENEFITS = ['pw.benefit1', 'pw.benefit2', 'pw.benefit3', 'pw.benefit4', 'pw.benefit5', 'pw.benefit6'];
const TRIAL: { icon: IconName; tKey: string; dKey: string }[] = [
  { icon: 'unlock', tKey: 'pw.t1t', dKey: 'pw.t1' },
  { icon: 'bell', tKey: 'pw.t2t', dKey: 'pw.t2' },
  { icon: 'star', tKey: 'pw.t3t', dKey: 'pw.t3' },
];

function PlanCard({ plan, selected, onPress, dark, t }: { plan: Plan; selected: boolean; onPress: () => void; dark: boolean; t: TFn }) {
  return (
    <Pressable onPress={onPress}
      className={'relative rounded-[18px] p-4 border-2 ' +
        (selected ? 'border-sage bg-[#EEF3EF] dark:bg-[#1b241f]' : 'border-line dark:border-line-d bg-card dark:bg-card-d')}
      style={selected ? { shadowColor: C.sage, shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 6 } } : undefined}>
      {plan.ribbonKey && (
        <View className="absolute -top-2.5 right-4 bg-sage px-2 py-0.5 rounded-full"
          style={{ shadowColor: C.sage, shadowOpacity: 0.4, shadowRadius: 8 }}>
          <Text className="text-white text-[10px] font-bold uppercase" style={{ letterSpacing: 0.4 }}>{t(plan.ribbonKey)}</Text>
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
                <Text className="text-[9.5px] font-bold uppercase text-sage" style={{ letterSpacing: 0.3 }}>{t(plan.trialKey)}</Text>
              </View>
            )}
          </View>
          <View className="mt-1 flex-row items-baseline gap-1.5">
            {plan.then && <Text className="text-[12.5px] text-sub dark:text-sub-d">{t('pw.then')}</Text>}
            <Text className="text-[15px] font-bold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{plan.price}</Text>
            <Text className="text-[12.5px] text-sub dark:text-sub-d">{t(plan.perKey)}</Text>
            {plan.oldPrice && <Text className="text-[12.5px] text-sub dark:text-sub-d" style={{ textDecorationLine: 'line-through' }}>{plan.oldPrice}</Text>}
          </View>
        </View>
        {(plan.sub || plan.saveKey) && (
          <View className="items-end">
            {plan.sub && (
              <Text className="text-[13px] font-semibold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>
                {plan.sub}{plan.subPerKey && <Text className="font-normal text-sub dark:text-sub-d">{t(plan.subPerKey)}</Text>}
              </Text>
            )}
            {plan.saveKey && <Text className="text-[11px] font-bold text-sage mt-0.5">{t(plan.saveKey)}</Text>}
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
  const [nowTs, setNowTs] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNowTs(Date.now()), 1000); return () => clearInterval(id); }, []);

  async function finishEntitled() {
    await refreshEntitlement();
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    router.replace('/home');
  }
  async function dismiss() {
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    router.replace('/home');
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

  const annual = planId === 'annual';
  const titleLines = t('pw.title').split('\n');
  const countdown = launchCountdown(nowTs);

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
              <Text style={{ fontSize: 40, color: '#fff', lineHeight: 44 }}>♛</Text>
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

        {/* launch-offer countdown (real fixed deadline; see lib/funnel) */}
        <View className="mt-5 flex-row items-center gap-3 rounded-[16px] p-3 bg-sage"
          style={{ shadowColor: C.sage, shadowOpacity: 0.3, shadowRadius: 22, shadowOffset: { width: 0, height: 8 } }}>
          <View className="w-9 h-9 rounded-xl items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}>
            <Icon name="clock" size={18} color="#fff" />
          </View>
          <View className="flex-1">
            <Text className="text-white text-[13.5px] font-bold">{t('pw.launchTitle')}</Text>
            <Text className="text-white/85 text-[12px] mt-0.5">{t('pw.launchSub')}</Text>
          </View>
          <Text className="text-white text-[19px] font-bold" style={{ fontVariant: ['tabular-nums'], letterSpacing: -0.4 }}>{countdown}</Text>
        </View>

        {/* everything you get */}
        <View className="mt-5 rounded-[18px] p-4 bg-card dark:bg-card-d border border-line dark:border-line-d">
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

        {/* how the trial works */}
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

        {/* anchor + plans */}
        <View className="mt-6 flex-row items-center justify-center gap-1.5">
          <Icon name="sparkles" size={13} color={C.sage} />
          <Text className="text-[12.5px] font-medium text-ink dark:text-ink-d">{t('pw.anchor')}</Text>
        </View>
        <View className="mt-3 gap-3">
          {PLANS.map((p) => (
            <PlanCard key={p.id} plan={p} selected={planId === p.id} onPress={() => setPlanId(p.id)} dark={dark} t={t} />
          ))}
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
          {t(annual ? 'pw.discTrial' : 'pw.discMonthly')}
        </Text>
        <View className="flex-row items-center justify-center mt-2 gap-2">
          <Pressable onPress={restore} hitSlop={10} className="px-1 py-1"><Text className="text-sage text-[12px] font-medium">{t('pw.restore')}</Text></Pressable>
          <Text className="text-sub dark:text-sub-d text-[12px]">·</Text>
          <Pressable onPress={() => Linking.openURL(TERMS_URL)} hitSlop={10} className="px-1 py-1"><Text className="text-sage text-[12px] font-medium">{t('pw.terms')}</Text></Pressable>
          <Text className="text-sub dark:text-sub-d text-[12px]">·</Text>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} hitSlop={10} className="px-1 py-1"><Text className="text-sage text-[12px] font-medium">{t('pw.privacy')}</Text></Pressable>
        </View>
      </View>
    </Screen>
  );
}
