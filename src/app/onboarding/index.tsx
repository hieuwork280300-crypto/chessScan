// Onboarding welcome — animated "scan → best move" demo hero, value pills, CTA into the quiz funnel.
// Entry of the activation funnel (Welcome → Quiz → Analyzing → Plan-ready → Commit → Notify → Paywall).

import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Board } from '@/components/Board';
import { Icon, type IconName } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { fenToPos } from '@/lib/board';
import { C } from '@/constants/colors';

const DEMO_FEN = '6k1/5ppp/8/8/8/8/5PPP/4R1K1';
const PHASES = ['scan', 'detect', 'flat', 'arrow', 'verdict'] as const;
const SZ = 192;

// The live demo: a real board reads to its best move (Re8#), looping. Tap to replay.
function ScanDemo({ dark }: { dark: boolean }) {
  const { t } = useApp();
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<(typeof PHASES)[number]>('scan');
  const tilt = useRef(new Animated.Value(1)).current; // 1 = tilted (camera), 0 = flat
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setPhase('scan');
    tilt.setValue(1);
    sweep.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(sweep, { toValue: 1, duration: 1250, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(sweep, { toValue: 0, duration: 1250, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    const timers = [
      setTimeout(() => setPhase('detect'), 1500),
      setTimeout(() => {
        setPhase('flat');
        Animated.timing(tilt, { toValue: 0, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      }, 2550),
      setTimeout(() => setPhase('arrow'), 3250),
      setTimeout(() => setPhase('verdict'), 4150),
      setTimeout(() => setRun((r) => r + 1), 7200),
    ];
    return () => { loop.stop(); timers.forEach(clearTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const idx = PHASES.indexOf(phase);
  const scanning = idx < 2;
  const rotateX = tilt.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '34deg'] });
  const rotateZ = tilt.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-7deg'] });
  const sweepY = sweep.interpolate({ inputRange: [0, 1], outputRange: [0, SZ - 3] });

  return (
    <Pressable onPress={() => setRun((r) => r + 1)} className="relative w-full items-center justify-center" style={{ height: 268 }}>
      <View pointerEvents="none" style={{ position: 'absolute', width: 230, height: 230, borderRadius: 115, backgroundColor: C.sage, opacity: 0.12 }} />
      <View className="rounded-[26px] p-3 bg-card dark:bg-card-d border border-line dark:border-line-d"
        style={{ shadowColor: '#463c28', shadowOpacity: 0.16, shadowRadius: 28, shadowOffset: { width: 0, height: 16 } }}>
        <View style={{ width: SZ, height: SZ, borderRadius: 12, overflow: 'hidden' }}>
          <Animated.View style={{ width: SZ, height: SZ, transform: [{ perspective: 620 }, { rotateX }, { rotateZ }] }}>
            <Board position={fenToPos(DEMO_FEN)} size={SZ} dark={dark}
              arrows={idx >= 3 ? [{ from: 'e1', to: 'e8', glow: true, color: C.sage, opacity: 0.95 }] : null} />
          </Animated.View>
          {scanning && (
            <Animated.View pointerEvents="none"
              style={{ position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: C.sage, transform: [{ translateY: sweepY }],
                shadowColor: C.sage, shadowOpacity: 0.85, shadowRadius: 8 }} />
          )}
          {idx === 1 && (['tl', 'tr', 'bl', 'br'] as const).map((c) => {
            const pos = { tl: { top: 4, left: 4 }, tr: { top: 4, right: 4 }, bl: { bottom: 4, left: 4 }, br: { bottom: 4, right: 4 } }[c];
            const borders = {
              tl: { borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 6 },
              tr: { borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 6 },
              bl: { borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 6 },
              br: { borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 6 },
            }[c];
            return <View key={c} pointerEvents="none" style={{ position: 'absolute', width: 20, height: 20, borderColor: '#fff', ...pos, ...borders }} />;
          })}
        </View>
      </View>

      <View style={{ position: 'absolute', bottom: 2 }}>
        {idx < 2 && (
          <View className="flex-row items-center gap-2 px-3.5 py-1.5 rounded-full" style={{ backgroundColor: 'rgba(26,26,26,0.85)' }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.sage }} />
            <Text className="text-white text-[12.5px] font-medium">{t('onb.demoReading')}</Text>
          </View>
        )}
        {idx === 2 && (
          <View className="flex-row items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-sage">
            <Icon name="check" size={14} strokeWidth={3} color="#fff" />
            <Text className="text-white text-[12.5px] font-semibold">{t('onb.demoRead')}</Text>
          </View>
        )}
        {idx >= 3 && (
          <View className="flex-row items-center gap-2 px-3.5 py-1.5 rounded-full bg-card dark:bg-card-d border border-line dark:border-line-d"
            style={{ shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
            <Text className="text-[12.5px] font-bold text-sage" style={{ fontVariant: ['tabular-nums'] }}>Re8</Text>
            <View style={{ width: 1, height: 12, backgroundColor: C.line }} />
            <Text className="text-[12px] font-medium text-ink dark:text-ink-d">{idx >= 4 ? t('onb.demoMate') : t('onb.demoBest')}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const PILLS: { icon: IconName; key: string }[] = [
  { icon: 'camera', key: 'onb.pillBoard' },
  { icon: 'sheet', key: 'onb.pillSheet' },
  { icon: 'sparkles', key: 'onb.pillEngine' },
];

export default function Welcome() {
  const { t, dark } = useApp();
  const titleLines = t('onb.welcomeTitle').split('\n');
  return (
    <Screen edges={{ top: true, bottom: true }}>
      <View className="flex-row items-center gap-2 px-7 pt-1">
        <View className="w-7 h-7 rounded-lg bg-sage items-center justify-center">
          <Image source={require('@/assets/images/logo-mark.png')} style={{ width: 19, height: 19 }} contentFit="contain" />
        </View>
        <Text className="text-[15px] font-bold text-ink dark:text-ink-d">ChessCopilot</Text>
      </View>

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="px-7 flex-grow justify-center">
        <ScanDemo dark={dark} />

        <View className="mt-5 items-center">
          <Text className="text-[29px] font-bold text-center text-ink dark:text-ink-d" style={{ lineHeight: 32, letterSpacing: -0.4 }}>
            {titleLines.map((l, i) => <Text key={i}>{l}{i < titleLines.length - 1 ? '\n' : ''}</Text>)}
          </Text>
          <Text className="mt-3 text-[15.5px] text-center text-sub dark:text-sub-d" style={{ lineHeight: 22, maxWidth: 300 }}>
            {t('onb.welcomeBody')}
          </Text>
        </View>

        <View className="mt-5 flex-row gap-2.5">
          {PILLS.map((p) => (
            <View key={p.key} className="flex-1 items-center gap-1.5 px-2 py-3 rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d">
              <Icon name={p.icon} size={18} color={C.sage} />
              <Text className="text-[12px] font-medium text-center text-ink dark:text-ink-d" style={{ lineHeight: 15 }}>{t(p.key)}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View className="px-7 pt-3 pb-2">
        <PrimaryButton onPress={() => router.push('/onboarding/quiz')} icon="arrowRight">{t('onb.getStarted')}</PrimaryButton>
        <Text className="text-center text-[12px] mt-2.5 text-sub dark:text-sub-d">{t('onb.replay')}</Text>
      </View>
    </Screen>
  );
}
