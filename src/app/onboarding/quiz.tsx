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

interface Opt { icon: string; label: string; desc: string }
interface Question { key: string; emoji: string; title: string; subtitle: string; options: Opt[] }

const QUESTIONS: Question[] = [
  {
    key: 'level', emoji: '👋', title: "What's your chess level?", subtitle: 'This helps us personalize your experience.',
    options: [
      { icon: '🌱', label: 'Complete beginner', desc: "I'm new to chess and learning the game." },
      { icon: '♟️', label: 'I know the basics', desc: 'I know how the pieces move and the rules.' },
      { icon: '📈', label: 'Intermediate', desc: 'I play regularly and understand basic strategies.' },
      { icon: '👑', label: 'Advanced / Expert', desc: 'I have a strong rating and deep understanding.' },
    ],
  },
  {
    key: 'where', emoji: '♟️', title: 'Where do you usually play?', subtitle: "We'll tailor your analysis to your games.",
    options: [
      { icon: '🌐', label: 'Online', desc: 'Chess.com, Lichess and other apps.' },
      { icon: '♟️', label: 'Over the board', desc: 'Real boards at home or a club.' },
      { icon: '🏆', label: 'In tournaments', desc: 'Rated, competitive games.' },
      { icon: '👥', label: 'Casual with friends', desc: 'Relaxed games, just for fun.' },
    ],
  },
  {
    key: 'scan', emoji: '📸', title: 'What will you scan most?', subtitle: "We'll optimize the scanner for you.",
    options: [
      { icon: '🧩', label: 'Positions to solve', desc: 'Find the best move in a position.' },
      { icon: '📷', label: 'Photos of real boards', desc: 'Snap a physical chess board.' },
      { icon: '📝', label: 'Paper score sheets', desc: 'Digitize handwritten games.' },
      { icon: '🖥️', label: 'Online screenshots', desc: 'Capture positions from a screen.' },
    ],
  },
  {
    key: 'goal', emoji: '🏆', title: "What's your main goal?", subtitle: "We'll focus on what matters to you.",
    options: [
      { icon: '🎯', label: 'Find the best move', desc: 'Instant engine recommendations.' },
      { icon: '🔁', label: 'Review my games', desc: 'Learn from every move you make.' },
      { icon: '📈', label: 'Reach a higher rating', desc: 'Train and climb the ranks.' },
      { icon: '🧠', label: 'Learn tactics & patterns', desc: 'Master key chess ideas.' },
    ],
  },
];

function Card({ opt, active, onPress, dark }: { opt: Opt; active: boolean; onPress: () => void; dark: boolean }) {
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
        <Text style={{ fontSize: 22 }}>{opt.icon}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-ink dark:text-ink-d" style={{ fontSize: 15, lineHeight: 19, fontWeight: '600' }}>{opt.label}</Text>
        <Text className="text-sub dark:text-sub-d" style={{ fontSize: 12.5, lineHeight: 17, marginTop: 2 }} numberOfLines={2}>{opt.desc}</Text>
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
          <Text className="mt-2 text-ink dark:text-ink-d" style={{ fontSize: 23, lineHeight: 28, fontWeight: '700' }}>{q.title}</Text>
          <Text className="mt-1.5 text-sub dark:text-sub-d" style={{ fontSize: 14, lineHeight: 19 }}>{q.subtitle}</Text>

          <View className="mt-5" style={{ gap: 10 }}>
            {q.options.map((opt) => (
              <Card key={opt.label} opt={opt} active={picked === opt.label} dark={dark} onPress={() => setAnswers((a) => ({ ...a, [q.key]: opt.label }))} />
            ))}
          </View>
        </Animated.View>
      </ScrollView>

      <View className="px-6 pt-2" style={{ paddingBottom: 24 }}>
        <PrimaryButton onPress={cont} disabled={!picked}>Continue</PrimaryButton>
      </View>
    </Screen>
  );
}
