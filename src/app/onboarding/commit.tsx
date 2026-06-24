// Onboarding commitment — a small 14-day plan with dated milestones, framed around the user's goal.

import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Icon, type IconName } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { loadQuiz } from '@/lib/storage';
import { upperCls } from '@/lib/i18n';
import { C } from '@/constants/colors';

export default function Commit() {
  const { t, lang } = useApp();
  const [reflect, setReflect] = useState<string | null>(null);
  useEffect(() => { loadQuiz().then((q) => setReflect(q.goal ?? q.level ?? null)); }, []);

  const milestones = useMemo(() => {
    const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
    const fmt = (ms: number) => {
      try { return new Date(ms).toLocaleDateString(locale, { month: 'short', day: 'numeric' }); } catch { return ''; }
    };
    const now = Date.now();
    return [
      { key: 'm1', icon: 'check' as IconName, date: fmt(now) },
      { key: 'm2', icon: 'check' as IconName, date: fmt(now + 7 * 864e5) },
      { key: 'm3', icon: 'trophy' as IconName, date: fmt(now + 14 * 864e5) },
    ];
  }, [lang]);

  const titleLines = t('cm.title').split('\n');

  return (
    <Screen edges={{ top: true, bottom: true }}>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="px-7 flex-grow justify-center">
        <View>
          <Text className={'text-[12px] font-bold text-sage ' + upperCls(lang)} style={{ letterSpacing: 1.6 }}>{t('cm.kicker')}</Text>
          <Text className="mt-2 text-[27px] font-bold text-ink dark:text-ink-d" style={{ lineHeight: 30, letterSpacing: -0.3 }}>
            {titleLines.join('\n')}
          </Text>
          {reflect && (
            <Text className="mt-2 text-[14px] text-sub dark:text-sub-d">
              {t('cm.sub')} <Text className="text-sage font-medium">“{t(reflect)}”</Text>
            </Text>
          )}
        </View>

        <View className="mt-8 pl-1 relative">
          <View pointerEvents="none" style={{ position: 'absolute', left: 19, top: 16, bottom: 16, width: 2, backgroundColor: C.sage, opacity: 0.25 }} />
          {milestones.map((m, i) => (
            <View key={m.key} className={'flex-row items-start gap-4 ' + (i < 2 ? 'pb-6' : '')}>
              <View className="w-10 h-10 rounded-full bg-sage items-center justify-center"
                style={{ shadowColor: C.sage, shadowOpacity: 0.32, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }}>
                <Icon name={m.icon} size={m.icon === 'trophy' ? 18 : 18} strokeWidth={2.5} color="#fff" />
              </View>
              <View className="pt-0.5 flex-1">
                <View className="flex-row items-center gap-2">
                  <Text className="text-[15px] font-bold text-ink dark:text-ink-d">{t('cm.' + m.key + 't')}</Text>
                  <Text className="text-[12px] font-medium text-sage" style={{ fontVariant: ['tabular-nums'] }}>{m.date}</Text>
                </View>
                <Text className="text-[13.5px] mt-0.5 text-sub dark:text-sub-d" style={{ lineHeight: 18 }}>{t('cm.' + m.key)}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View className="px-7 pt-3 pb-2">
        <View className="flex-row items-center justify-center gap-1.5 mb-2.5">
          <Icon name="sparkles" size={13} color={C.sage} />
          <Text className="text-[12.5px] font-medium text-ink dark:text-ink-d">{t('cm.reassure')}</Text>
        </View>
        <PrimaryButton onPress={() => router.push('/onboarding/notify')} icon="arrowRight">{t('cm.cta')}</PrimaryButton>
      </View>
    </Screen>
  );
}
