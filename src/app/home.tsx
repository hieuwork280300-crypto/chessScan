// Home — two scan tiles + saved games rail. Ported from prototype.

import { useCallback, useState } from 'react';
import { Alert, ScrollView, Text, View, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Board } from '@/components/Board';
import { Icon, type IconName } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { fenToPos } from '@/lib/board';
import { upperCls } from '@/lib/i18n';
import { SCAN_FEN, STD_FEN } from '@/constants/chess';
import { C } from '@/constants/colors';
import { boardForGame, loadGames, openGame } from '@/lib/games';
import { checkScan, scansLeftToday } from '@/lib/scanLimit';
import { startLive } from '@/lib/liveStore';
import type { SavedGame } from '@/types/chess';

// Paired "real source → recognized readout" thumbnails (ported from the design prototype):
// a photographed source sits behind, the app's digital read-out card floats in front.
const CARD_SHADOW = { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 3 } as const;
const SRC_SHADOW = { shadowColor: '#46320f', shadowOpacity: 0.26, shadowRadius: 7, shadowOffset: { width: 0, height: 6 } } as const;

function MiniPositionArt() {
  const { t } = useApp();
  const pos = fenToPos(STD_FEN);
  return (
    <View className="relative w-[96px] h-[80px]">
      {/* source board behind — a BARE board laid back, like a photo of a real board on a table. We
          foreshorten it with scaleY (vertical squash) + a slight rotateZ tilt INSTEAD of a 3D
          perspective/rotateX: RN's `perspective` rasterizes differently per platform (it's
          density-dependent on Android), so the same value made the board taller on iOS → it overlapped
          the read-out card. scaleY is a plain 2D affine transform → pixel-identical on iOS & Android.
          0.67 ≈ cos(48°), matching the original tilt's height. */}
      <View
        className="absolute left-0 top-0"
        style={{ transform: [{ scaleY: 0.67 }, { rotateZ: '-9deg' }], ...SRC_SHADOW, zIndex: 1 }}>
        <Board position={pos} size={60} />
      </View>
      {/* recognized digital card in front — zIndex keeps it ABOVE the 3D-tilted board, whose
          forward-leaning bottom edge would otherwise poke over it where they overlap */}
      <View
        className="absolute right-0 bottom-0 rounded-[8px] p-1 bg-card dark:bg-card-d border border-line dark:border-line-d"
        style={{ ...CARD_SHADOW, zIndex: 2 }}>
        <View className="rounded-[4px] overflow-hidden">
          <Board position={pos} size={48} arrows={[{ from: 'g1', to: 'f3', width: 5, glow: true }]} />
        </View>
        <View className="flex-row items-center gap-1 px-0.5 pt-0.5">
          <View className="w-1 h-1 rounded-full bg-sage" />
          <Text numberOfLines={1} className="text-[6.5px] font-bold text-ink dark:text-ink-d leading-none">{t('home.demoMove')}</Text>
        </View>
      </View>
    </View>
  );
}

function MiniSheetArt() {
  const { t, lang } = useApp();
  const rows = [['1', 'e4', 'e5'], ['2', 'Nf3', 'Nc6'], ['3', 'Bb5', 'a6'], ['4', 'Ba4', 'Nf6']];
  return (
    <View className="relative w-[96px] h-[80px]">
      {/* photographed score sheet behind */}
      <View
        className="absolute left-0 top-1 w-[58px] rounded-[5px] overflow-hidden bg-paper border border-paper-line"
        style={{ transform: [{ rotate: '-7deg' }], ...SRC_SHADOW }}>
        <Text className={'px-1.5 pt-1 pb-0.5 text-[5px] text-paper-label font-semibold ' + upperCls(lang)}>{t('saved.scoreSheet')}</Text>
        {rows.map((r, i) => (
          <View key={i} className="flex-row px-1.5 py-px border-t border-dashed border-paper-line">
            <Text className="w-[7px] text-[5px] text-paper-label">{r[0]}</Text>
            <Text className="flex-1 font-hand text-[10px] leading-none text-paper-ink">{r[1]}</Text>
            <Text className="flex-1 font-hand text-[10px] leading-none text-paper-ink">{r[2]}</Text>
          </View>
        ))}
      </View>
      {/* recognized digital readout card front */}
      <View
        className="absolute right-0 bottom-0 w-[52px] rounded-[8px] p-1.5 bg-card dark:bg-card-d border border-line dark:border-line-d"
        style={CARD_SHADOW}>
        {rows.map((r, i) => (
          <View key={i} className="flex-row py-px">
            <Text className="w-[7px] text-[6px] text-sub dark:text-sub-d">{r[0]}</Text>
            <Text className="flex-1 text-[7px] font-semibold text-ink dark:text-ink-d leading-none">{r[1]}</Text>
            <Text className="flex-1 text-[7px] font-semibold text-ink dark:text-ink-d leading-none">{r[2]}</Text>
          </View>
        ))}
        <View className="flex-row items-center gap-0.5 pt-0.5">
          <Icon name="check" size={8} strokeWidth={3} color={C.sage} />
          <Text className="text-[6.5px] font-bold leading-none text-sage">{t('home.demoRead')}</Text>
        </View>
      </View>
    </View>
  );
}

function HomeTile({ icon, title, sub, art, onPress }: {
  icon: IconName; title: string; sub: string; art: React.ReactNode; onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-[20px] p-4 pl-5 bg-card dark:bg-card-d border border-line dark:border-line-d active:opacity-95"
      style={{ shadowColor: '#3c2d14', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}>
      <View className="flex-1">
        <View className="w-11 h-11 rounded-2xl bg-sage/12 dark:bg-sage/20 items-center justify-center">
          <Icon name={icon} size={22} color={C.sage} />
        </View>
        <Text className="mt-3.5 text-[20px] font-bold text-ink dark:text-ink-d">{title}</Text>
        <Text className="mt-0.5 text-[14px] text-sub dark:text-sub-d">{sub}</Text>
      </View>
      <View>{art}</View>
    </Pressable>
  );
}

function TypeChip({ type }: { type: 'P' | 'S' }) {
  return (
    <View className="absolute top-1.5 left-1.5 w-5 h-5 rounded-md items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}>
      <Icon name={type === 'P' ? 'image' : 'fileText'} size={12} strokeWidth={2} color={C.white} />
    </View>
  );
}

function SavedThumb({ game }: { game: SavedGame }) {
  const b = boardForGame(game);
  return (
    <Pressable onPress={() => openGame(game)} className="w-[88px] active:opacity-70">
      <View className="rounded-[10px] overflow-hidden border border-line dark:border-line-d">
        <Board position={b.pos} size={88} arrows={b.arrow ? [{ from: b.arrow[0], to: b.arrow[1], width: 4 }] : null} />
        <TypeChip type={game.type} />
      </View>
      <Text numberOfLines={1} className="mt-2 text-[12px] font-semibold text-ink dark:text-ink-d">{game.title}</Text>
      <Text className="text-[11px] text-sub dark:text-sub-d">{game.dateSavedLabel}</Text>
    </Pressable>
  );
}

export default function Home() {
  const { t, lang, entitled } = useApp();
  const [games, setGames] = useState<SavedGame[]>([]);
  // Today's remaining allowance, shown up front so the tier's daily cap is transparent (not a surprise
  // only when it runs out). null = not loaded / not entitled → the line is hidden.
  const [scansLeft, setScansLeft] = useState<number | null>(null);
  // Live date instead of a hard-coded label (which would read the same wrong day forever).
  const greeting = (() => {
    try {
      return new Date().toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
        weekday: 'long', month: 'long', day: 'numeric',
      });
    } catch { return t('home.greeting'); }
  })();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadGames().then((g) => { if (active) setGames(g); });
      if (entitled) scansLeftToday().then((n) => { if (active) setScansLeft(n); }).catch(() => {});
      else setScansLeft(null);
      return () => { active = false; };
    }, [entitled]),
  );

  // Charge-first gate: a scan is a Pro feature. Unentitled users hit the paywall instead.
  function showScanLimit(canUpgrade: boolean) {
    Alert.alert(
      t('scan.limitTitle'),
      canUpgrade ? t('scan.limitUpgradeBody') : t('scan.limitBody'),
      canUpgrade
        ? [
            { text: t('scan.upgrade'), onPress: () => router.push({ pathname: '/onboarding/paywall', params: { gate: '1' } }) },
            { text: t('common.ok'), style: 'cancel' },
          ]
        : [{ text: t('common.ok') }],
    );
  }
  async function startScan(mode: 'board' | 'sheet') {
    if (!entitled) { router.push({ pathname: '/onboarding/paywall', params: { gate: '1' } }); return; }
    // The tier's honest daily allowance — tell the user up front rather than after framing a shot.
    const gate = await checkScan();
    if (!gate.ok) { showScanLimit(gate.canUpgrade); return; }
    router.push({ pathname: '/camera', params: { mode } });
  }
  function startLiveGame() {
    if (!entitled) { router.push({ pathname: '/onboarding/paywall', params: { gate: '1' } }); return; }
    startLive();
    router.push('/live');
  }

  // v1: live OTB move-by-move recording is hidden. The score-sheet flow already covers "review my
  // whole game" more reliably (one scan + validation), and per-move scanning is fragile on physical
  // boards, costly (one API call per move), and looks like cheating in tournament halls. The code
  // (live.tsx, liveGame.ts, liveStore.ts) is kept intact — flip this to true to bring it back in v2.
  const LIVE_ENABLED = false;

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-5 pb-1">
        <View>
          <Text className="text-[13px] font-medium text-sage">{greeting}</Text>
          <Text className="text-[26px] font-bold text-ink dark:text-ink-d">ChessCopilot</Text>
          {entitled && scansLeft != null && (
            <Text className="text-[12px] font-medium text-sub dark:text-sub-d mt-0.5">{t('home.scansLeft', { n: scansLeft })}</Text>
          )}
        </View>
        <SettingsButton />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pb-8">
        <View className="gap-3.5 mt-2">
          <HomeTile
            icon="scan" title={t('home.scanPosition')} sub={t('home.scanPositionSub')}
            art={<MiniPositionArt />}
            onPress={() => startScan('board')}
          />
          <HomeTile
            icon="sheet" title={t('home.scanSheet')} sub={t('home.scanSheetSub')}
            art={<MiniSheetArt />}
            onPress={() => startScan('sheet')}
          />
          {LIVE_ENABLED && (
            <HomeTile
              icon="camera" title={t('home.live')} sub={t('home.liveSub')}
              art={<Board position={fenToPos(SCAN_FEN)} size={72} arrows={[{ from: 'f3', to: 'g5', width: 4, glow: true }]} />}
              onPress={startLiveGame}
            />
          )}
        </View>

        <View className="mt-8">
          <Pressable onPress={() => router.push('/saved')} className="flex-row items-center justify-between mb-3">
            <Text className="text-[14px] font-semibold text-ink dark:text-ink-d">{t('home.savedGames')}</Text>
            <View className="flex-row items-center gap-1">
              <Text className="text-[13px] font-medium text-sage">{t('home.all')}</Text>
              <Icon name="arrowRight" size={16} strokeWidth={1.75} color={C.sage} />
            </View>
          </Pressable>
          {games.length === 0 ? (
            <View className="rounded-[14px] border border-dashed border-line dark:border-line-d px-4 py-6 items-center">
              <Icon name="bookmark" size={22} color={C.sub} />
              <Text className="mt-2 text-[13px] text-sub dark:text-sub-d text-center">
                {t('home.noGames')}
              </Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4">
              {games.map((g) => <SavedThumb key={g.id} game={g} />)}
            </ScrollView>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
