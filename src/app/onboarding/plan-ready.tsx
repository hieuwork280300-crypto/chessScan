// Onboarding "plan ready" reveal — pays off the quiz before the commitment + paywall screens.
// (No fake social-proof line — owner decision: keep only honest copy.)

import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Icon, type IconName } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { loadQuiz } from '@/lib/storage';
import { upperCls } from '@/lib/i18n';
import { C } from '@/constants/colors';

const ROWS: { icon: IconName; key: string }[] = [
  { icon: 'sparkles', key: 'pr.row1' },
  { icon: 'scan', key: 'pr.row2' },
  { icon: 'target', key: 'pr.row3' },
];

export default function PlanReady() {
  const { t, lang } = useApp();
  const [reflect, setReflect] = useState<string | null>(null); // the quiz goal/level i18n key
  useEffect(() => { loadQuiz().then((q) => setReflect(q.goal ?? q.level ?? null)); }, []);
  const titleLines = t('pr.title').split('\n');

  return (
    <Screen edges={{ top: true, bottom: true }}>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="px-7 flex-grow justify-center">
        <View className="items-center">
          <View className="items-center justify-center">
            <View pointerEvents="none" style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: C.sage, opacity: 0.18 }} />
            <View className="w-[76px] h-[76px] rounded-[26px] bg-sage items-center justify-center"
              style={{ shadowColor: C.sage, shadowOpacity: 0.34, shadowRadius: 22, shadowOffset: { width: 0, height: 8 } }}>
              <Icon name="check" size={38} strokeWidth={3} color="#fff" />
            </View>
          </View>
          <View className="mt-5 px-2.5 py-1 rounded-full bg-sage/12 dark:bg-sage/20">
            <Text className={'text-[11px] font-bold text-sage ' + upperCls(lang)} style={{ letterSpacing: 1.3 }}>{t('pr.badge')}</Text>
          </View>
          <Text className="mt-3 text-[27px] font-bold text-center text-ink dark:text-ink-d" style={{ lineHeight: 31, letterSpacing: -0.3 }}>
            {titleLines.join('\n')}
          </Text>
          {reflect && (
            <Text className="mt-2 text-[14px] text-sub dark:text-sub-d">
              {t('pr.for')} “<Text className="text-sage font-medium">{t(reflect)}</Text>”
            </Text>
          )}
        </View>

        <View className="mt-7 rounded-[20px] p-4 bg-card dark:bg-card-d border border-line dark:border-line-d gap-3.5">
          {ROWS.map((r) => (
            <View key={r.key} className="flex-row items-center gap-3.5">
              <View className="w-10 h-10 rounded-2xl bg-sage/12 dark:bg-sage/20 items-center justify-center">
                <Icon name={r.icon} size={19} color={C.sage} />
              </View>
              <Text className="flex-1 text-[14.5px] font-medium text-ink dark:text-ink-d">{t(r.key)}</Text>
              <Icon name="check" size={17} strokeWidth={2.5} color={C.sage} />
            </View>
          ))}
        </View>

        <View className="mt-6 flex-row items-center justify-center gap-1.5">
          <Icon name="sparkles" size={14} color={C.sage} />
          <Text className="text-[12.5px] font-semibold text-sage">{t('pw.poweredBy')}</Text>
        </View>
      </ScrollView>

      <View className="px-7 pt-3 pb-2">
        <PrimaryButton onPress={() => router.replace('/onboarding/paywall')} icon="arrowRight">{t('pr.cta')}</PrimaryButton>
      </View>
    </Screen>
  );
}
