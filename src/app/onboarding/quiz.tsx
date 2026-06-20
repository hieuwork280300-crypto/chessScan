// Onboarding quiz — selectable cards (icon + title + description, sage tick when chosen).
// Left-aligned question with an inline progress header. Each step slides in (RN Animated).

import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { IconButton } from '@/components/ui/IconButton';
import { Icon } from '@/components/Icon';
import { C } from '@/constants/colors';
import { useApp } from '@/lib/AppContext';
import { saveQuiz } from '@/lib/storage';

// labelKey/descKey are i18n keys (EN+VN); labelKey is ALSO the stored answer value, so the saved
// answer is language-stable and screens that reflect it back (analyzing, paywall) re-translate it.
interface Opt { icon: string; labelKey: string; descKey: string }
interface Question { key: string; emoji: string; titleKey: string; subKey: string; options: Opt[] }

const QUESTIONS: Question[] = [
  {
    key: 'level', emoji: '👋', titleKey: 'quiz.level.t', subKey: 'quiz.level.s',
    options: [
      { icon: '🌱', labelKey: 'quiz.level.o1', descKey: 'quiz.level.o1d' },
      { icon: '♟️', labelKey: 'quiz.level.o2', descKey: 'quiz.level.o2d' },
      { icon: '📈', labelKey: 'quiz.level.o3', descKey: 'quiz.level.o3d' },
      { icon: '👑', labelKey: 'quiz.level.o4', descKey: 'quiz.level.o4d' },
    ],
  },
  {
    key: 'where', emoji: '♟️', titleKey: 'quiz.where.t', subKey: 'quiz.where.s',
    options: [
      { icon: '🌐', labelKey: 'quiz.where.o1', descKey: 'quiz.where.o1d' },
      { icon: '♟️', labelKey: 'quiz.where.o2', descKey: 'quiz.where.o2d' },
      { icon: '🏆', labelKey: 'quiz.where.o3', descKey: 'quiz.where.o3d' },
      { icon: '👥', labelKey: 'quiz.where.o4', descKey: 'quiz.where.o4d' },
    ],
  },
  {
    key: 'scan', emoji: '📸', titleKey: 'quiz.scan.t', subKey: 'quiz.scan.s',
    options: [
      { icon: '🧩', labelKey: 'quiz.scan.o1', descKey: 'quiz.scan.o1d' },
      { icon: '📷', labelKey: 'quiz.scan.o2', descKey: 'quiz.scan.o2d' },
      { icon: '📝', labelKey: 'quiz.scan.o3', descKey: 'quiz.scan.o3d' },
      { icon: '🖥️', labelKey: 'quiz.scan.o4', descKey: 'quiz.scan.o4d' },
    ],
  },
  {
    key: 'goal', emoji: '🏆', titleKey: 'quiz.goal.t', subKey: 'quiz.goal.s',
    options: [
      { icon: '🎯', labelKey: 'quiz.goal.o1', descKey: 'quiz.goal.o1d' },
      { icon: '🔁', labelKey: 'quiz.goal.o2', descKey: 'quiz.goal.o2d' },
      { icon: '📈', labelKey: 'quiz.goal.o3', descKey: 'quiz.goal.o3d' },
      { icon: '🧠', labelKey: 'quiz.goal.o4', descKey: 'quiz.goal.o4d' },
    ],
  },
];

function Card({ icon, label, desc, active, onPress, dark }: { icon: string; label: string; desc: string; active: boolean; onPress: () => void; dark: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      className={'flex-row items-center gap-3.5 rounded-[16px] p-3.5 border-2 ' +
        (active ? 'border-sage bg-[#E3EDE5] dark:bg-[#23332a]'
          : 'border-line dark:border-line-d bg-card dark:bg-card-d')}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.99 : 1 }] })}>
      <View
        className={'w-11 h-11 rounded-xl items-center justify-center ' +
          (active ? 'bg-white/70 dark:bg-black/20' : 'bg-sage/10 dark:bg-sage/15')}>
        <Text style={{ fontSize: 22 }}>{icon}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-ink dark:text-ink-d" style={{ fontSize: 15, lineHeight: 19, fontWeight: '600' }}>{label}</Text>
        <Text className="text-sub dark:text-sub-d" style={{ fontSize: 12.5, lineHeight: 17, marginTop: 2 }} numberOfLines={2}>{desc}</Text>
      </View>
      <View
        className={'w-6 h-6 rounded-full items-center justify-center ' +
          (active ? 'bg-sage' : 'border-2 border-[#D2C9B8] dark:border-[#3a3d42]')}>
        {active && <Icon name="check" size={14} strokeWidth={3} color={C.white} />}
      </View>
    </Pressable>
  );
}

export default function Quiz() {
  const { dark, t } = useApp();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const anim = useRef(new Animated.Value(1)).current;

  const q = QUESTIONS[step];
  const isLast = step === QUESTIONS.length - 1;
  const picked = answers[q.key];

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [step, anim]);

  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [26, 0] });

  function back() {
    if (step > 0) setStep(step - 1);
    else router.back();
  }
  function cont() {
    if (!picked) return;
    Animated.timing(anim, { toValue: 0, duration: 170, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      if (isLast) {
        saveQuiz(answers);
        router.push('/onboarding/analyzing');
      } else {
        setStep((s) => s + 1);
      }
    });
  }

  return (
    <Screen edges={{ top: true, bottom: false }}>
      {/* inline header: back · progress · step counter */}
      <View className="flex-row items-center gap-3 px-3 pt-1">
        <IconButton name="chevronLeft" label={t('common.back')} size={22} onPress={back} />
        <View className="flex-1 flex-row gap-1.5">
          {QUESTIONS.map((_, i) => (
            <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? C.sage : dark ? '#2A2D31' : '#E2DACB' }} />
          ))}
        </View>
        <Text numberOfLines={1} className="text-sub dark:text-sub-d text-right" style={{ fontSize: 13, fontWeight: '500', minWidth: 78 }}>
          {t('onb.step', { n: step + 1, total: QUESTIONS.length })}
        </Text>
      </View>

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 20, paddingBottom: 16 }}>
        <Animated.View style={{ opacity: anim, transform: [{ translateX }] }}>
          <Text style={{ fontSize: 30 }}>{q.emoji}</Text>
          <Text className="mt-2 text-ink dark:text-ink-d" style={{ fontSize: 23, lineHeight: 28, fontWeight: '700' }}>{t(q.titleKey)}</Text>
          <Text className="mt-1.5 text-sub dark:text-sub-d" style={{ fontSize: 14, lineHeight: 19 }}>{t(q.subKey)}</Text>

          <View className="mt-5" style={{ gap: 10 }}>
            {q.options.map((opt) => (
              <Card key={opt.labelKey} icon={opt.icon} label={t(opt.labelKey)} desc={t(opt.descKey)} active={picked === opt.labelKey} dark={dark} onPress={() => setAnswers((a) => ({ ...a, [q.key]: opt.labelKey }))} />
            ))}
          </View>
        </Animated.View>
      </ScrollView>

      <View className="px-6 pt-2" style={{ paddingBottom: 24 }}>
        <PrimaryButton onPress={cont} disabled={!picked}>{t('onb.continue')}</PrimaryButton>
      </View>
    </Screen>
  );
}
