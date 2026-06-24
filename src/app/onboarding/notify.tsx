// Onboarding notification priming — a soft ask before the OS prompt. Both buttons proceed to the
// paywall; "Allow" attempts a real permission request IF expo-notifications is linked (optional, so
// this stays Expo-Go-safe and adds no hard native dep). Wire the dep in to make the ask real.

import { Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { C } from '@/constants/colors';

async function askNotificationPermission(): Promise<void> {
  try {
    // Optional: only requests if expo-notifications is actually linked into the build.
    const mod = require('expo-notifications') as { requestPermissionsAsync?: () => Promise<unknown> };
    if (mod?.requestPermissionsAsync) await mod.requestPermissionsAsync();
  } catch {
    /* not linked → priming-only; no-op */
  }
}

export default function Notify() {
  const { t } = useApp();
  function proceed() { router.replace('/onboarding/paywall'); }
  return (
    <Screen edges={{ top: true, bottom: true }}>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="px-7 flex-grow justify-center">
        <View className="items-center">
          <View className="items-center justify-center">
            <View pointerEvents="none" style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: C.sage, opacity: 0.18 }} />
            <View className="w-[76px] h-[76px] rounded-[26px] bg-sage items-center justify-center"
              style={{ shadowColor: C.sage, shadowOpacity: 0.34, shadowRadius: 22, shadowOffset: { width: 0, height: 8 } }}>
              <Icon name="bell" size={34} strokeWidth={1.8} color="#fff" />
            </View>
          </View>
          <Text className="mt-5 text-[27px] font-bold text-center text-ink dark:text-ink-d" style={{ letterSpacing: -0.3 }}>{t('nt.title')}</Text>
          <Text className="mt-2.5 text-[15px] text-center text-sub dark:text-sub-d" style={{ lineHeight: 22, maxWidth: 300 }}>{t('nt.body')}</Text>
        </View>

        {/* faux notification preview */}
        <View className="mt-8 rounded-[20px] p-3.5 bg-card dark:bg-card-d border border-line dark:border-line-d flex-row items-start gap-3"
          style={{ shadowColor: '#463c28', shadowOpacity: 0.14, shadowRadius: 22, shadowOffset: { width: 0, height: 12 } }}>
          <View className="w-9 h-9 rounded-[9px] bg-sage items-center justify-center">
            <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 24, height: 24 }} contentFit="contain" />
          </View>
          <View className="flex-1">
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-bold text-ink dark:text-ink-d">ChessCopilot</Text>
              <Text className="text-[11px] text-sub dark:text-sub-d">{t('nt.now')}</Text>
            </View>
            <Text className="text-[12.5px] mt-0.5 text-ink dark:text-ink-d" style={{ lineHeight: 17 }}>{t('nt.previewBody')}</Text>
          </View>
        </View>
      </ScrollView>

      <View className="px-7 pt-3 pb-2">
        <PrimaryButton onPress={() => { void askNotificationPermission().finally(proceed); }} icon="bell">{t('nt.allow')}</PrimaryButton>
        <Pressable onPress={proceed} className="items-center justify-center mt-3" style={{ minHeight: 40 }}>
          <Text className="text-[14px] font-medium text-sub dark:text-sub-d">{t('nt.later')}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
