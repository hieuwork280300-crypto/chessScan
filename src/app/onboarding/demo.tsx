// Onboarding product tour — a swipeable carousel of REAL app screenshots shown between the quiz
// and the analyzing interstitial. Walks the user through the actual screens they'll use:
//   1 snap a board  →  2 best move  →  3 score sheet  →  4 game review (the payoff, last).
// Slides 1-3 highlight the real control (Analyze / Suggest / Analyze) with a pulsing hotspot the
// user TAPS to advance. The final review slide is a guided reveal: tap the blunder stat → the red
// marker + explanation appears; tap the red marker → the green "better move" marker appears; then
// a CTA finishes the tour. Screenshots live in assets/images/tour/ (real app, downscaled).

import { useRef, useState, useEffect } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View, useWindowDimensions, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useApp } from '@/lib/AppContext';
import { upperCls } from '@/lib/i18n';
import { C } from '@/constants/colors';

// Real screenshots are 1206×2622 (iPhone) → this aspect keeps them uncropped inside the frame.
const AR = 1206 / 2622;

interface Slide {
  img: number; titleKey: string; subKey: string;
  hotspot?: { x: number; y: number; control: string };  // slides 1-3: tap this real control to advance
  review?: boolean;                                      // last slide: guided blunder→better-move reveal
}
const SLIDES: Slide[] = [
  { img: require('@/assets/images/tour/snap-board.png'), titleKey: 'tour.s1.t', subKey: 'tour.s1.s', hotspot: { x: 0.5, y: 0.92, control: 'Analyze' } },
  { img: require('@/assets/images/tour/best-move.png'), titleKey: 'tour.s2.t', subKey: 'tour.s2.s', hotspot: { x: 0.18, y: 0.63, control: 'Suggest' } },
  { img: require('@/assets/images/tour/scoresheet.png'), titleKey: 'tour.s3.t', subKey: 'tour.s3.s', hotspot: { x: 0.5, y: 0.92, control: 'Analyze' } },
  { img: require('@/assets/images/tour/review.png'), titleKey: 'tour.s4.t', subKey: 'tour.s4.s', review: true },
];

// Positions (fractions of the frame) of the review markers on review.png.
const REVIEW = {
  blunderStat: { x: 0.28, y: 0.47 },  // the "1 blunders" stat — first thing to tap
  blunder: { x: 0.4, y: 0.685 },      // BLUNDER · You played Nxd7
  better: { x: 0.24, y: 0.75 },       // BETTER MOVES · Qxd7
};

// Pulsing ring sitting on a control/region in the screenshot. Tappable when onPress is given.
function Ring({ frameW, frameH, x, y, color, sizeF, testID, onPress }: {
  frameW: number; frameH: number; x: number; y: number; color: string; sizeF: number; testID?: string; onPress?: () => void;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 850, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 850, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const R = frameW * sizeF;
  const ring = (
    <Animated.View pointerEvents="none"
      style={{
        width: R, height: R, borderRadius: R / 2, borderWidth: 3, borderColor: color, backgroundColor: color + '20',
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.15] }) }],
      }} />
  );
  const box = { position: 'absolute' as const, left: x * frameW - R / 2, top: y * frameH - R / 2, width: R, height: R, alignItems: 'center' as const, justifyContent: 'center' as const };
  if (!onPress) return <View pointerEvents="none" style={box}>{ring}</View>;
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityLabel={testID} hitSlop={16} style={box}>
      {ring}
    </Pressable>
  );
}

// Small coloured-dot + text legend row (revealed step by step on the review slide).
function LegendRow({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-2.5">
      <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: color }} />
      <Text className="text-[13.5px] font-semibold text-ink dark:text-ink-d">{label}</Text>
    </View>
  );
}

function Hint({ label }: { label: string }) {
  return (
    <View className="mt-3 flex-row items-center gap-2 px-3.5 py-2 rounded-full bg-sage/12 dark:bg-sage/20">
      <Text className="text-[15px]">👆</Text>
      <Text className="text-[13.5px] font-semibold text-sage">{label}</Text>
    </View>
  );
}

export default function Demo() {
  const { dark, t, lang } = useApp();
  const { width: W, height: H } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [idx, setIdx] = useState(0);
  const [reviewStep, setReviewStep] = useState(0); // 0 = nothing, 1 = blunder shown, 2 = better move shown

  // Frame sized to fit the available height (screenshot is tall), capped so caption + legend still fit.
  let frameW = Math.min(W * 0.72, 250);
  let frameH = frameW / AR;
  const maxH = H * 0.54;
  if (frameH > maxH) { frameH = maxH; frameW = frameH * AR; }

  const last = SLIDES.length - 1;

  // The review reveal is per-visit: always start fresh when we're not on the review slide.
  useEffect(() => { if (idx !== last) setReviewStep(0); }, [idx, last]);

  function onScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    setIdx(Math.round(e.nativeEvent.contentOffset.x / W));
  }
  function advanceFrom(i: number) {
    scrollRef.current?.scrollTo({ x: (i + 1) * W, animated: true });
    setIdx(i + 1);
  }
  // Header back steps to the PREVIOUS slide; only leaves the tour (→ quiz) from the first slide.
  function goBack() {
    if (idx > 0) {
      scrollRef.current?.scrollTo({ x: (idx - 1) * W, animated: true });
      setIdx(idx - 1);
    } else {
      router.back();
    }
  }

  return (
    <Screen edges={{ top: true, bottom: true }}>
      <View className="flex-row items-center px-3 pt-1">
        <IconButton name="chevronLeft" label={t('common.back')} size={22} onPress={goBack} />
        <Text className={'flex-1 text-center mr-9 text-[12px] font-bold text-sage ' + upperCls(lang)} style={{ letterSpacing: 1.6 }}>
          {t('tour.kicker')}
        </Text>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        className="flex-1">
        {SLIDES.map((s, i) => (
          <View key={s.titleKey} style={{ width: W }} className="items-center justify-center px-8">
            {/* phone frame — outer casts shadow, inner clips the screenshot */}
            <View style={{ shadowColor: '#000', shadowOpacity: dark ? 0.55 : 0.2, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } }}>
              <View style={{
                width: frameW, height: frameH, borderRadius: frameW * 0.13, overflow: 'hidden',
                borderWidth: 4, borderColor: dark ? '#000' : '#111',
              }}>
                <Image source={s.img} style={{ width: '100%', height: '100%' }} contentFit="cover" />

                {s.hotspot && (
                  <Ring frameW={frameW} frameH={frameH} x={s.hotspot.x} y={s.hotspot.y} color={C.sage} sizeF={0.22}
                    testID={`tour-hotspot-${i}`} onPress={() => advanceFrom(i)} />
                )}

                {s.review && (
                  <>
                    {reviewStep === 0 && (
                      <Ring frameW={frameW} frameH={frameH} x={REVIEW.blunderStat.x} y={REVIEW.blunderStat.y} color={C.neg} sizeF={0.2}
                        testID="review-step-0" onPress={() => setReviewStep(1)} />
                    )}
                    {reviewStep >= 1 && (
                      <Ring frameW={frameW} frameH={frameH} x={REVIEW.blunder.x} y={REVIEW.blunder.y} color={C.neg} sizeF={0.17}
                        testID="review-step-1" onPress={reviewStep === 1 ? () => setReviewStep(2) : undefined} />
                    )}
                    {reviewStep >= 2 && (
                      <Ring frameW={frameW} frameH={frameH} x={REVIEW.better.x} y={REVIEW.better.y} color={C.sage} sizeF={0.17} />
                    )}
                  </>
                )}
              </View>
            </View>

            <Text className="mt-5 text-[22px] font-bold text-center text-ink dark:text-ink-d" style={{ lineHeight: 27, letterSpacing: -0.3 }}>
              {t(s.titleKey)}
            </Text>
            <Text className="mt-1.5 text-[13.5px] text-center text-sub dark:text-sub-d" style={{ lineHeight: 18, maxWidth: 320 }}>
              {t(s.subKey)}
            </Text>

            {/* tap-to-advance hint (slides 1-3) */}
            {s.hotspot && <Hint label={t('tour.tap', { control: s.hotspot.control })} />}

            {/* review slide: step-revealed legend + guiding hint */}
            {s.review && (
              <>
                {reviewStep >= 1 && (
                  <View className="mt-3 gap-2">
                    <LegendRow color={C.neg} label={t('tour.s4.a1')} />
                    {reviewStep >= 2 && <LegendRow color={C.sage} label={t('tour.s4.a2')} />}
                  </View>
                )}
                {reviewStep < 2 && <Hint label={reviewStep === 0 ? t('tour.reviewStep0') : t('tour.reviewStep1')} />}
              </>
            )}
          </View>
        ))}
      </ScrollView>

      {/* page dots */}
      <View className="flex-row items-center justify-center gap-2 pt-3 pb-1">
        {SLIDES.map((s, i) => (
          <View key={s.titleKey}
            style={{
              height: 7, borderRadius: 4, width: i === idx ? 22 : 7,
              backgroundColor: i === idx ? C.sage : (dark ? '#3a3d42' : '#D8CFC0'),
            }} />
        ))}
      </View>

      {/* last slide gets an explicit finish CTA; earlier slides advance by tapping the screen, with a low-key Skip */}
      {idx >= last ? (
        <View className="px-7 pt-1 pb-6">
          <PrimaryButton onPress={() => router.push('/onboarding/analyzing')} icon="arrowRight">{t('tour.cta')}</PrimaryButton>
        </View>
      ) : (
        <Pressable onPress={() => router.push('/onboarding/analyzing')} hitSlop={12} className="py-3 active:opacity-70">
          <Text className="text-center text-[13px] font-medium text-sub dark:text-sub-d">{t('tour.skip')}</Text>
        </Pressable>
      )}
    </Screen>
  );
}
