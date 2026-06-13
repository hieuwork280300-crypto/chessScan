// Live OTB recording — scan the board after each move; the app infers what was played and builds
// the game move-by-move (PGN), then hands off to the post-game Review. NO engine advice is shown
// while recording (that would be cheating in a real game) — analysis is for AFTER the game.

import { useCallback, useReducer } from 'react';
import { Chess } from 'chess.js';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { TextLink } from '@/components/ui/TextLink';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Board } from '@/components/Board';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { fenToPos } from '@/lib/board';
import { STD_FEN } from '@/constants/chess';
import { getLive, startLive, clearLive, popLive } from '@/lib/liveStore';
import { setScan } from '@/lib/scanStore';
import { validateSheet } from '@/lib/validation';
import type { SheetMove } from '@/lib/recognition';
import { C } from '@/constants/colors';

function rebuildFen(baseFen: string, sans: string[]): string {
  try {
    const c = new Chess(baseFen);
    for (const s of sans) c.move(s);
    return c.fen();
  } catch { return baseFen; }
}

export default function Live() {
  const { t, dark } = useApp();
  const insets = useSafeAreaInsets();
  const [, force] = useReducer((n: number) => n + 1, 0);

  // Re-read the (module-level) session each time we return from a scan.
  useFocusEffect(useCallback(() => { force(); }, []));

  let live = getLive();
  if (!live) live = startLive();

  const started = !!live.currentFen;
  const pos = fenToPos(live.currentFen || `${STD_FEN} w - - 0 1`);
  const sans = live.sans;
  const rows: { n: number; w?: string; b?: string }[] = [];
  for (let i = 0; i < sans.length; i += 2) rows.push({ n: i / 2 + 1, w: sans[i], b: sans[i + 1] });

  function scanMove() {
    router.push({ pathname: '/camera', params: { mode: 'board', live: '1' } });
  }
  function undo() {
    popLive((s) => rebuildFen(live!.baseFen, s));
    force();
  }
  function finish() {
    const moves: SheetMove[] = [];
    for (let i = 0; i < sans.length; i += 2) moves.push({ moveNumber: i / 2 + 1, white: sans[i], black: sans[i + 1] });
    const v = validateSheet(moves);
    setScan({
      mode: 'sheet', plies: v.plies, cells: v.cells, firstError: v.firstError,
      sheetMoves: moves, uncertainMoves: [],
    });
    clearLive();
    router.replace({ pathname: '/review', params: { mode: 'sheet' } });
  }
  function quit() { clearLive(); router.back(); }

  return (
    <Screen edges={{ top: true, bottom: false }}>
      <View className="flex-row items-center justify-between px-2">
        <TextLink onPress={quit} className="px-1">{t('common.cancel')}</TextLink>
        <Text className="text-[16px] font-semibold text-ink dark:text-ink-d">{t('live.title')}</Text>
        <SettingsButton />
      </View>

      <ScrollView className="flex-1 px-6 pt-1" showsVerticalScrollIndicator={false}>
        <View className="items-center mt-1">
          <Board position={pos} size={300} dark={dark} />
        </View>

        <Text className="text-center text-[13px] text-sub dark:text-sub-d mt-3 px-4">
          {!started ? t('live.hintStart') : t('live.hintNext', { n: sans.length })}
        </Text>

        {rows.length > 0 && (
          <View className="rounded-[12px] border border-line dark:border-line-d bg-card dark:bg-card-d mt-4 overflow-hidden">
            {rows.map((r, i) => (
              <View key={r.n} className={'flex-row items-center px-3 py-1.5 ' + (i ? 'border-t border-[#F0EBE0] dark:border-[#23262b]' : '')}>
                <Text className="w-[30px] text-[13px] text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>{r.n}.</Text>
                <Text className="flex-1 text-[15px] font-medium text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{r.w}</Text>
                <Text className="flex-1 text-[15px] font-medium text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{r.b ?? ''}</Text>
              </View>
            ))}
          </View>
        )}
        <View className="h-3" />
      </ScrollView>

      <View className="px-6 border-t border-line dark:border-line-d bg-bg dark:bg-bg-d" style={{ paddingTop: 10, paddingBottom: insets.bottom + 10, gap: 8 }}>
        <PrimaryButton onPress={scanMove} icon="camera">{started ? t('live.scanMove') : t('live.scanStart')}</PrimaryButton>
        <View className="flex-row gap-2">
          {sans.length > 0 && (
            <Pressable onPress={undo} className="flex-1 h-11 rounded-2xl border border-line dark:border-line-d flex-row items-center justify-center gap-1.5 active:opacity-80">
              <Icon name="retry" size={15} color={C.sub} />
              <Text className="text-[14px] font-medium text-ink dark:text-ink-d">{t('live.undo')}</Text>
            </Pressable>
          )}
          {sans.length > 0 && (
            <Pressable onPress={finish} className="flex-1 h-11 rounded-2xl bg-sage flex-row items-center justify-center gap-1.5 active:opacity-90">
              <Icon name="check" size={16} strokeWidth={2.5} color={C.white} />
              <Text className="text-[14px] font-semibold text-white">{t('live.finish')}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Screen>
  );
}
