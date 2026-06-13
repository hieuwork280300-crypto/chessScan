// Onboarding welcome — Chess Scan's real value props (scan position / scan score sheet /
// real engine). Entry of the activation funnel.

import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useApp } from '@/lib/AppContext';
import { C } from '@/constants/colors';
import { SocialProof } from '@/constants/socialProof';

const FEATURES = [
  { emoji: '📸', title: 'Scan any position', sub: 'Photo, screenshot, or paper board → the best move in seconds.' },
  { emoji: '📋', title: 'Scan your score sheet', sub: 'Snap a handwritten game and review it move by move.' },
  { emoji: '🧠', title: 'Real engine analysis', sub: 'Stockfish shows the top lines and the evaluation.' },
];

export default function Welcome() {
  const { t } = useApp();
  return (
    <Screen>
      <View className="flex-1 px-7 justify-center">
        {/* hero */}
        <View className="items-center">
          <View
            className="items-center justify-center"
            style={{ width: 104, height: 104, borderRadius: 32, backgroundColor: C.sage, shadowColor: C.sage, shadowOpacity: 0.4, shadowRadius: 28, shadowOffset: { width: 0, height: 14 }, elevation: 10 }}>
            <Text style={{ fontSize: 56, color: '#fff', marginTop: -4 }}>♛</Text>
          </View>
          <Text className="mt-5 text-ink dark:text-ink-d" style={{ fontSize: 30, fontWeight: '700' }}>Chess Scan</Text>
          <Text className="mt-2 text-sub dark:text-sub-d text-center" style={{ fontSize: 16, lineHeight: 23, maxWidth: 300 }}>Scan any board. Get the best move in seconds.</Text>
          {SocialProof.SHOW && (
            <View className="flex-row items-center mt-3" style={{ gap: 7 }}>
              <Text style={{ color: C.amber, fontSize: 13, letterSpacing: 1 }}>★★★★★</Text>
              <Text className="text-ink dark:text-ink-d" style={{ fontSize: 13, fontWeight: '800' }}>{SocialProof.rating}</Text>
              <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13 }}>·</Text>
              <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13 }}>{t('pw.players', { count: SocialProof.players })}</Text>
            </View>
          )}
        </View>

        {/* features */}
        <View className="gap-3 mt-9">
          {FEATURES.map((f) => (
            <View
              key={f.title}
              className="flex-row items-center gap-3.5 p-4 rounded-[18px] bg-card dark:bg-card-d border border-line dark:border-line-d"
              style={{ shadowColor: '#3c2d14', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 1 }}>
              <View className="w-12 h-12 rounded-2xl bg-sage/12 dark:bg-sage/20 items-center justify-center">
                <Text style={{ fontSize: 24 }}>{f.emoji}</Text>
              </View>
              <View className="flex-1">
                <Text className="text-[16px] font-bold text-ink dark:text-ink-d">{f.title}</Text>
                <Text className="text-[13px] text-sub dark:text-sub-d mt-0.5" style={{ lineHeight: 18 }}>{f.sub}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View className="px-7 pb-8">
        <PrimaryButton onPress={() => router.push('/onboarding/quiz')} icon="arrowRight">Get Started</PrimaryButton>
      </View>
    </Screen>
  );
}
