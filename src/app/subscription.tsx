// Subscription ("My Plan") — the dedicated subscription hub reached from Settings. Shows the
// Free/Pro status and what Pro includes. FREE → opens the paywall (gate mode) to actually buy;
// PRO → manage via the store. All purchase logic stays in lib/purchases; this screen never touches
// RevenueCat directly. Matches the saved-game flow: it sits one push above Settings, so Back returns
// there.

import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { C } from '@/constants/colors';
import { upperCls } from '@/lib/i18n';
import { restorePurchases, currentPlanTitleKey } from '@/lib/purchases';
import { MANAGE_SUBS_IOS, MANAGE_SUBS_ANDROID } from '@/constants/links';

// Same benefit set as the paywall, kept in sync with pw.benefit* keys.
const BENEFITS = ['pw.benefit1', 'pw.benefit2', 'pw.benefit3', 'pw.benefit4'];

export default function Subscription() {
  const { t, entitled, refreshEntitlement, toast, lang } = useApp();
  const [restoring, setRestoring] = useState(false);
  // The user's ACTUAL plan name (Casual / Pro / Yearly) so the status shows the plan they bought.
  const [planKey, setPlanKey] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    currentPlanTitleKey().then((k) => { if (active) setPlanKey(k); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const planName = t(planKey ?? 'settings.pro');

  async function onRestore() {
    if (restoring) return;
    setRestoring(true);
    try {
      const ok = await restorePurchases();
      await refreshEntitlement();
      toast(ok ? t('settings.pro') : t('settings.free'));
    } catch {
      toast(t('pw.storeError'));
    } finally {
      setRestoring(false);
    }
  }
  const manageSubs = () => Linking.openURL(Platform.OS === 'ios' ? MANAGE_SUBS_IOS : MANAGE_SUBS_ANDROID);
  const upgrade = () => router.push({ pathname: '/onboarding/paywall', params: { gate: '1' } });

  return (
    <Screen>
      <View className="flex-row items-center px-3 pb-1">
        <IconButton name="chevronLeft" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        <Text className="text-[20px] font-bold text-ink dark:text-ink-d ml-1">{t('sub.title')}</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pb-10">
        {/* status card */}
        <View className="mt-2 rounded-[20px] bg-card dark:bg-card-d border border-line dark:border-line-d px-5 py-6 items-center">
          <View className="w-16 h-16 rounded-2xl items-center justify-center bg-sage">
            <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 44, height: 44 }} contentFit="contain" />
          </View>
          <Text className="mt-3 text-[18px] font-bold text-ink dark:text-ink-d">{t('sub.proName')}</Text>
          <View className={'mt-2 px-3 py-1 rounded-full ' + (entitled ? 'bg-sage/15' : 'bg-black/5 dark:bg-white/10')}>
            <Text className={'text-[12.5px] font-bold ' + (entitled ? 'text-sage' : 'text-sub dark:text-sub-d')}>
              {entitled ? t('sub.statusPro', { plan: planName }) : t('sub.statusFree')}
            </Text>
          </View>
          <Text className="mt-2 text-[13px] text-sub dark:text-sub-d text-center">
            {entitled ? t('sub.proBlurb') : t('sub.upgradeBlurb')}
          </Text>
        </View>

        {/* benefits */}
        <Text className={'mt-7 px-1 pb-2 text-[12px] font-semibold tracking-wide text-sub dark:text-sub-d ' + upperCls(lang)}>
          {t('sub.benefitsTitle')}
        </Text>
        <View className="rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d px-4">
          {BENEFITS.map((b, i) => (
            <View
              key={b}
              className={'flex-row items-center gap-3 py-3.5 ' + (i ? 'border-t border-line dark:border-line-d' : '')}>
              <Text className="flex-1 text-[14.5px] text-ink dark:text-ink-d">{t(b)}</Text>
              {entitled && <Icon name="check" size={16} color={C.sage} />}
            </View>
          ))}
        </View>

        {/* CTA */}
        <View className="mt-7">
          {entitled ? (
            <Pressable
              onPress={manageSubs}
              className="w-full min-h-[52px] rounded-2xl border border-line dark:border-line-d bg-card dark:bg-card-d items-center justify-center active:opacity-80">
              <Text className="text-[16px] font-semibold text-ink dark:text-ink-d">{t('settings.manageSub')}</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={upgrade}
              className="w-full flex-row items-center justify-center gap-2 active:opacity-90"
              style={{
                minHeight: 54, borderRadius: 18, backgroundColor: C.sage,
                shadowColor: C.sage, shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 5,
              }}>
              <Text className="text-white text-[16.5px] font-bold">{t('settings.upgradeToPro')}</Text>
              <Text style={{ color: '#fff', fontSize: 17 }}>→</Text>
            </Pressable>
          )}
          <Pressable onPress={onRestore} hitSlop={8} className="mt-3 py-2 items-center active:opacity-70">
            <Text className="text-sage text-[13px] font-medium">{restoring ? '…' : t('settings.restore')}</Text>
          </Pressable>
        </View>

        {/* footer links */}
        <View className="flex-row items-center justify-center mt-1" style={{ gap: 8 }}>
          <Pressable onPress={() => router.push('/legal/terms')} hitSlop={8} className="py-1">
            <Text className="text-sub dark:text-sub-d text-[12px]">{t('settings.terms')}</Text>
          </Pressable>
          <Text className="text-sub dark:text-sub-d text-[12px]">·</Text>
          <Pressable onPress={() => router.push('/legal/privacy')} hitSlop={8} className="py-1">
            <Text className="text-sub dark:text-sub-d text-[12px]">{t('settings.privacy')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}
