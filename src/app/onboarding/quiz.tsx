// Onboarding quiz — 5 steps: 4 option questions + 1 interactive board puzzle. Selectable cards with a
// sage tick; the puzzle slides the chosen piece and gives feedback. Answers (option i18n keys) saved
// for the analyzing/plan/paywall screens to reflect back, re-translated.

import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { Board } from '@/components/Board';
import { Icon, type IconName } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { fenToPos, squareTopLeft } from '@/lib/board';
import { PIECE_SVG } from '@/constants/pieces';
import { C } from '@/constants/colors';
import { saveQuiz } from '@/lib/storage';
import type { PieceCode, Square } from '@/types/chess';

interface Opt { icon: IconName; labelKey: string; descKey: string }
interface PuzzleMove { from: Square; to: Square; san: string; labelKey: string; best: boolean }
interface Question {
  key?: string; kickerKey: string; qKey: string; helpKey: string;
  type?: 'board'; options?: Opt[];
  fen?: string; moves?: PuzzleMove[]; okKey?: string; mehKey?: string;
}

const QUIZ: Question[] = [
  { key: 'level', kickerKey: 'quiz.level.k', qKey: 'quiz.level.t', helpKey: 'quiz.level.s', options: [
    { icon: 'sprout', labelKey: 'quiz.level.o1', descKey: 'quiz.level.o1d' },
    { icon: 'bookOpen', labelKey: 'quiz.level.o2', descKey: 'quiz.level.o2d' },
    { icon: 'trendingUp', labelKey: 'quiz.level.o3', descKey: 'quiz.level.o3d' },
    { icon: 'crown', labelKey: 'quiz.level.o4', descKey: 'quiz.level.o4d' },
  ] },
  { key: 'where', kickerKey: 'quiz.where.k', qKey: 'quiz.where.t', helpKey: 'quiz.where.s', options: [
    { icon: 'globe', labelKey: 'quiz.where.o1', descKey: 'quiz.where.o1d' },
    { icon: 'grid', labelKey: 'quiz.where.o2', descKey: 'quiz.where.o2d' },
    { icon: 'trophy', labelKey: 'quiz.where.o3', descKey: 'quiz.where.o3d' },
    { icon: 'users', labelKey: 'quiz.where.o4', descKey: 'quiz.where.o4d' },
  ] },
  { type: 'board', kickerKey: 'quiz.puzzle.k', qKey: 'quiz.puzzle.q', helpKey: 'quiz.puzzle.help',
    // Bishop on b3 wins the queen on d5 via the legal diagonal b3-c4-d5 (the original design had the
    // bishop on d4, which can't move straight up to d5 — an illegal bishop move).
    fen: '6k1/5ppp/8/3q4/8/1B6/5PPP/6K1',
    moves: [
      { from: 'b3', to: 'd5', san: 'Bxd5', labelKey: 'quiz.puzzle.take', best: true },
      { from: 'g2', to: 'g3', san: 'g3', labelKey: 'quiz.puzzle.quiet', best: false },
    ],
    okKey: 'quiz.puzzle.ok', mehKey: 'quiz.puzzle.meh' },
  { key: 'scan', kickerKey: 'quiz.scan.k', qKey: 'quiz.scan.t', helpKey: 'quiz.scan.s', options: [
    { icon: 'puzzle', labelKey: 'quiz.scan.o1', descKey: 'quiz.scan.o1d' },
    { icon: 'camera', labelKey: 'quiz.scan.o2', descKey: 'quiz.scan.o2d' },
    { icon: 'sheet', labelKey: 'quiz.scan.o3', descKey: 'quiz.scan.o3d' },
    { icon: 'monitor', labelKey: 'quiz.scan.o4', descKey: 'quiz.scan.o4d' },
  ] },
  { key: 'goal', kickerKey: 'quiz.goal.k', qKey: 'quiz.goal.t', helpKey: 'quiz.goal.s', options: [
    { icon: 'target', labelKey: 'quiz.goal.o1', descKey: 'quiz.goal.o1d' },
    { icon: 'rotate', labelKey: 'quiz.goal.o2', descKey: 'quiz.goal.o2d' },
    { icon: 'trendingUp', labelKey: 'quiz.goal.o3', descKey: 'quiz.goal.o3d' },
    { icon: 'sparkles', labelKey: 'quiz.goal.o4', descKey: 'quiz.goal.o4d' },
  ] },
];

const SZ = 244;
const CELL = SZ / 8;

// Interactive puzzle: tap a candidate move on the board, the piece slides, then feedback appears.
function BoardQuestion({ q, dark, answered, onAnswer }: {
  q: Question; dark: boolean; answered: boolean; onAnswer: (best: boolean) => void;
}) {
  const { t } = useApp();
  const base = fenToPos(q.fen as string);
  const [chosen, setChosen] = useState<PuzzleMove | null>(null);
  const [done, setDone] = useState(answered);
  const slide = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    if (!chosen) loop.start();
    return () => loop.stop();
  }, [chosen, pulse]);

  function pick(m: PuzzleMove) {
    if (chosen) return;
    setChosen(m);
    Animated.timing(slide, { toValue: 1, duration: 420, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: true })
      .start(() => { setDone(true); onAnswer(m.best); });
  }

  const sliding = chosen && !done;
  let renderPos = base;
  let arrows: { from: Square; to: Square; color?: string; opacity?: number; dashed?: boolean; glow?: boolean; width?: number }[] | null = null;
  if (sliding) { renderPos = { ...base }; delete renderPos[chosen.from]; }
  else if (done && chosen) {
    renderPos = { ...base, [chosen.to]: base[chosen.from] }; delete renderPos[chosen.from];
    arrows = [{ from: chosen.from, to: chosen.to, glow: chosen.best, color: chosen.best ? C.sage : C.amber, opacity: 0.92 }];
  } else {
    arrows = (q.moves as PuzzleMove[]).map((m) => ({ from: m.from, to: m.to, color: C.sage, opacity: 0.3, dashed: true, width: SZ * 0.018 }));
  }

  const floatPiece: PieceCode | null = sliding && chosen ? (base[chosen.from] as PieceCode) : null;
  const from = floatPiece && chosen ? squareTopLeft(chosen.from, CELL) : null;
  const to = floatPiece && chosen ? squareTopLeft(chosen.to, CELL) : null;

  return (
    <View className="items-center">
      <View style={{ width: SZ, height: SZ }}>
        <Board position={renderPos} size={SZ} dark={dark} arrows={arrows}
          onSquarePress={done ? undefined : (sq) => { const m = (q.moves as PuzzleMove[]).find((x) => x.to === sq); if (m) pick(m); }} />

        {/* pulsing tap targets (pre-answer) */}
        {!chosen && (q.moves as PuzzleMove[]).map((m) => {
          const c = squareTopLeft(m.to, CELL);
          return (
            <Animated.View key={m.to} pointerEvents="none"
              style={{ position: 'absolute', left: c.left + CELL * 0.24, top: c.top + CELL * 0.24, width: CELL * 0.52, height: CELL * 0.52,
                borderRadius: CELL * 0.26, borderWidth: 2, borderColor: C.sage, backgroundColor: 'rgba(92,122,107,0.25)',
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.1] }) }] }} />
          );
        })}

        {/* sliding piece */}
        {floatPiece && from && to && PIECE_SVG[floatPiece] && (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: from.left, top: from.top, width: CELL, height: CELL, zIndex: 5,
            transform: [
              { translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, to.left - from.left] }) },
              { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, to.top - from.top] }) },
            ] }}>
            <SvgXml xml={PIECE_SVG[floatPiece]} width={CELL} height={CELL} />
          </Animated.View>
        )}
      </View>

      <View className="w-full mt-4" style={{ minHeight: 64 }}>
        {!done ? (
          <View className="flex-row gap-2.5">
            {(q.moves as PuzzleMove[]).map((m) => (
              <Pressable key={m.san} onPress={() => pick(m)} disabled={!!chosen}
                className="flex-1 rounded-[14px] px-3 py-3 border-2 border-line dark:border-line-d bg-card dark:bg-card-d active:opacity-80"
                style={{ opacity: chosen ? 0.6 : 1 }}>
                <Text className="text-[14px] font-semibold text-ink dark:text-ink-d">{t(m.labelKey)}</Text>
                <Text className="text-[12px] mt-0.5 text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>{m.san}</Text>
              </Pressable>
            ))}
          </View>
        ) : chosen ? (
          <View className={'flex-row items-center gap-2.5 rounded-[14px] p-3.5 border ' +
            (chosen.best ? 'bg-sage/10 dark:bg-sage/20 border-sage/30' : 'bg-amber/10 border-amber/30')}>
            <View className="w-7 h-7 rounded-full items-center justify-center" style={{ backgroundColor: chosen.best ? C.sage : C.amber }}>
              <Icon name={chosen.best ? 'check' : 'sparkles'} size={16} strokeWidth={2.5} color="#fff" />
            </View>
            <Text className="flex-1 text-[13.5px] font-medium text-ink dark:text-ink-d" style={{ lineHeight: 18 }}>
              {t(chosen.best ? (q.okKey as string) : (q.mehKey as string))}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function OptionCard({ opt, on, onPress, dark }: { opt: Opt; on: boolean; onPress: () => void; dark: boolean }) {
  const { t } = useApp();
  return (
    <Pressable onPress={onPress}
      className={'flex-row items-center gap-4 rounded-[18px] p-4 border-2 active:opacity-90 ' +
        (on ? 'border-sage bg-sage/[0.08] dark:bg-sage/[0.15]' : 'border-line dark:border-line-d bg-card dark:bg-card-d')}>
      <View className={'w-12 h-12 rounded-2xl items-center justify-center ' + (on ? 'bg-sage' : 'bg-sage/10 dark:bg-sage/15')}>
        <Icon name={opt.icon} size={22} color={on ? '#fff' : C.sage} />
      </View>
      <View className="flex-1">
        <Text className="text-[15.5px] font-semibold text-ink dark:text-ink-d" style={{ lineHeight: 19 }}>{t(opt.labelKey)}</Text>
        <Text className="text-[13px] mt-0.5 text-sub dark:text-sub-d" style={{ lineHeight: 17 }}>{t(opt.descKey)}</Text>
      </View>
      <View className={'w-6 h-6 rounded-full items-center justify-center ' + (on ? 'bg-sage' : 'border-2 border-[#D2C9B8] dark:border-[#3a3d42]')}>
        {on && <Icon name="check" size={14} strokeWidth={3} color="#fff" />}
      </View>
    </Pressable>
  );
}

export default function Quiz() {
  const { dark, t } = useApp();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => Array(QUIZ.length).fill(null));
  const anim = useRef(new Animated.Value(1)).current;
  const cur = QUIZ[step];
  const picked = answers[step];

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [step, anim]);

  function choose(i: number) { setAnswers((a) => { const n = a.slice(); n[step] = i; return n; }); }
  function back() { if (step === 0) router.back(); else setStep((s) => s - 1); }
  function cont() {
    if (picked == null) return;
    if (step === QUIZ.length - 1) {
      // Store the chosen option's i18n KEY per question (language-stable; re-translated downstream).
      const out: Record<string, string> = {};
      QUIZ.forEach((quizQ, i) => {
        if (quizQ.key && quizQ.options && answers[i] != null) out[quizQ.key] = quizQ.options[answers[i] as number].labelKey;
      });
      saveQuiz(out);
      router.push('/onboarding/analyzing');
    } else {
      setStep((s) => s + 1);
    }
  }

  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [22, 0] });

  return (
    <Screen edges={{ top: true, bottom: false }}>
      <View className="flex-row items-center gap-3 px-3 pt-1">
        <IconButton name="chevronLeft" label={t('common.back')} size={22} onPress={back} />
        <View className="flex-1 flex-row gap-1.5">
          {QUIZ.map((_, i) => (
            <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? C.sage : (dark ? '#2A2D31' : '#E2DACB') }} />
          ))}
        </View>
        <Text className="text-[13px] font-medium text-sub dark:text-sub-d" style={{ minWidth: 78, textAlign: 'right' }}>
          {t('onb.step', { n: step + 1, total: QUIZ.length })}
        </Text>
      </View>

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="px-6 flex-grow justify-center py-5">
        <Animated.View style={{ opacity: anim, transform: [{ translateX }] }}>
          <Text className="text-[12px] font-bold uppercase text-sage" style={{ letterSpacing: 1.6 }}>{t(cur.kickerKey)}</Text>
          <Text className="mt-2 text-[25px] font-bold text-ink dark:text-ink-d" style={{ lineHeight: 30, letterSpacing: -0.3 }}>{t(cur.qKey)}</Text>
          <Text className="mt-1.5 text-[14px] text-sub dark:text-sub-d">{t(cur.helpKey)}</Text>

          {cur.type === 'board' ? (
            <View className="mt-5">
              <BoardQuestion key={step} q={cur} dark={dark} answered={picked != null} onAnswer={() => choose(1)} />
            </View>
          ) : (
            <View className="mt-6 gap-3">
              {(cur.options as Opt[]).map((o, i) => (
                <OptionCard key={o.labelKey} opt={o} on={picked === i} dark={dark} onPress={() => choose(i)} />
              ))}
            </View>
          )}
        </Animated.View>
      </ScrollView>

      <View className="px-6 pt-2.5 pb-6">
        <Pressable onPress={cont} disabled={picked == null}
          className="w-full rounded-2xl bg-sage flex-row items-center justify-center active:opacity-90"
          style={{ minHeight: 52, opacity: picked == null ? 0.4 : 1 }}>
          <Text className="text-white text-[16px] font-semibold">{t('onb.continue')}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
