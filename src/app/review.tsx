// Game Review — unified screen for position + sheet. Interactive multi-PV: tap a line to
// select it; the move strip + board step through that line. Ported from the prototype.

import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Board } from '@/components/Board';
import { EvalBar } from '@/components/EvalBar';
import { Icon, type IconName } from '@/components/Icon';
import { SaveGameDialog, type SaveForm } from '@/components/SaveGameDialog';
import { useApp } from '@/lib/AppContext';
import { computeLinePositions, fmtCp, fenToPos, whiteShare } from '@/lib/board';
import { buildLines, GAME_PLIES } from '@/lib/mockData';
import { sharePGN, copyText } from '@/lib/share';
import { openInLichess } from '@/lib/lichess';
import { buildPGN } from '@/lib/pgn';
import { useEngine } from '@/lib/engine/EngineProvider';
import { reviewGame, type GameReview, type PositionEval } from '@/lib/gameReview';
import { getScan } from '@/lib/scanStore';
import { fenAtPly } from '@/lib/validation';
import { addGame, newGameId, shortDate } from '@/lib/games';
import { STD_FEN, SCAN_FEN, STARTING_FEN } from '@/constants/chess';
import { C, ink, sub } from '@/constants/colors';
import type { MultiPVLine, Ply, Result, ReviewMode, SavedGame } from '@/types/chess';

function qualityClasses(q: string | undefined, active: boolean): string {
  if (active) return 'bg-sage';
  if (q === 'best') return 'bg-sage/20 border border-sage/40';
  if (q === 'good') return 'bg-sage/10 border border-sage/25';
  if (q === 'inaccuracy') return 'bg-amber/15 border border-amber/30';
  if (q === 'mistake') return 'bg-amber/35 border border-amber/50';
  if (q === 'blunder') return 'border';
  return 'bg-card dark:bg-card-d border border-line dark:border-line-d';
}
// Blunders use a red wash that Tailwind's arbitrary opacity can't express via a token here.
function qualityStyle(q: string | undefined): { backgroundColor?: string; borderColor?: string } {
  if (q === 'blunder') return { backgroundColor: 'rgba(194,83,63,0.22)', borderColor: 'rgba(194,83,63,0.5)' };
  return {};
}

// Cache the (expensive) per-move review keyed by the game's move sequence — re-opening is instant.
const reviewCache = new Map<string, GameReview>();
const evalsCache = new Map<string, number[]>();

function PVRow({ line, selected, badge, onSelect }: {
  line: MultiPVLine; selected: boolean; badge: 'best' | 'yourgame' | null; onSelect: () => void;
}) {
  const { dark } = useApp();
  const cont = line.plies.slice(1, 9).map((p) => p.san).join(' ');
  const evalPos = line.evalCp >= 0;
  return (
    <Pressable
      onPress={onSelect}
      className={'flex-1 justify-center px-3 py-3 border-l-[3px] ' +
        (selected ? 'bg-sage/10 border-sage' : 'bg-card dark:bg-card-d border-transparent')}>
      <View className="flex-row items-center gap-2.5">
        <Text className={'w-[44px] text-[14px] font-bold ' + (evalPos ? 'text-sage' : 'text-sub dark:text-sub-d')} style={{ fontVariant: ['tabular-nums'] }}>
          {fmtCp(line.evalCp)}
        </Text>
        {selected
          ? <View className="w-3 h-3 rounded-full bg-sage" />
          : <View className="w-3 h-3 rounded-full border-2 border-[#CFC6B4] dark:border-[#3a3d42]" />}
        <Icon name={selected ? 'chevronDown' : 'chevronRight'} size={15} color={selected ? C.sage : (dark ? '#5d6065' : '#B7AE9D')} />
        <Text className={'text-[15px] font-bold ' + (selected ? 'text-sage' : 'text-ink dark:text-ink-d')} style={{ fontVariant: ['tabular-nums'] }}>
          {line.plies[0]?.san}
        </Text>
        {badge === 'best' && <View className="ml-auto bg-sage/15 px-1.5 py-0.5 rounded"><Text className="text-[10px] font-bold uppercase text-sage">Best</Text></View>}
        {badge === 'yourgame' && <View className="ml-auto bg-amber/15 px-1.5 py-0.5 rounded"><Text className="text-[10px] font-bold uppercase text-amber">Your game</Text></View>}
      </View>
      <Text numberOfLines={1} className="mt-1 pl-[56px] text-[12.5px] text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>{cont} …</Text>
    </Pressable>
  );
}

function NavBtn({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled: boolean }) {
  const { dark } = useApp();
  return (
    <Pressable
      onPress={onPress} disabled={disabled}
      className="flex-1 h-11 rounded-2xl items-center justify-center bg-card dark:bg-card-d border border-line dark:border-line-d"
      style={{ opacity: disabled ? 0.35 : 1 }}>
      <Icon name={icon} size={17} color={ink(dark)} />
      <Text className="text-[10px] font-medium text-ink dark:text-ink-d">{label}</Text>
    </Pressable>
  );
}

function ActionBtn({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { dark } = useApp();
  return (
    <Pressable onPress={onPress} className="h-11 flex-1 rounded-2xl flex-row items-center justify-center gap-1 px-1 bg-card dark:bg-card-d border border-line dark:border-line-d">
      <Icon name={icon} size={16} color={ink(dark)} />
      <Text numberOfLines={1} className="text-[12px] font-medium text-ink dark:text-ink-d">{label}</Text>
    </Pressable>
  );
}

const BOARD = 300;

export default function Review() {
  const { t, dark, toast, profile } = useApp();
  const params = useLocalSearchParams<{ mode?: string; title?: string; fen?: string }>();
  const mode: ReviewMode = params.mode === 'sheet' ? 'sheet' : 'position';
  const isSheet = mode === 'sheet';
  const insets = useSafeAreaInsets();
  const { analyze } = useEngine();

  // Use the real scan when present (FEN for a position, recognized game for a sheet).
  const scan = useMemo(() => getScan(), []);
  const posFen = params.fen || (scan?.mode === 'position' ? scan.fen : undefined) || `${SCAN_FEN} w - - 0 1`;
  const sheetPlies: Ply[] = (scan?.mode === 'sheet' && scan.plies?.length) ? scan.plies : GAME_PLIES;

  const startPos = useMemo(() => (isSheet ? fenToPos(STD_FEN) : fenToPos(posFen)), [isSheet, posFen]);

  function initialLines(): MultiPVLine[] {
    // Position: start with a single EMPTY line (no moves) so the scanned board shows as-is until
    // the engine replies. The old mock lines belonged to a different position — applying their
    // moves to a real scan produced illegal boards (phantom queens/rooks).
    if (!isSheet) return [{ evalCp: 0, badge: 'best', plies: [] }];
    const base = buildLines('sheet');
    return [{ evalCp: 0, badge: 'yourgame', plies: sheetPlies }, ...base.slice(1)];
  }

  const [lines, setLines] = useState<MultiPVLine[]>(initialLines);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLines(initialLines());
    setAnalyzing(true);
    (async () => {
      try {
        const fen = isSheet ? STARTING_FEN : posFen;
        const res = await analyze(fen, { multipv: 3, depth: 16 });
        if (cancelled || !res.lines.length) return;
        if (isSheet) {
          setLines([{ evalCp: 0, badge: 'yourgame', plies: sheetPlies }, ...res.lines.slice(0, 2)]);
        } else {
          setLines(res.lines.slice(0, 3).map((l, i) => (i === 0 ? { ...l, badge: 'best' } : l)));
        }
      } catch {
        /* keep mock lines */
      } finally {
        if (!cancelled) setAnalyzing(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, posFen]);

  // Prefill the Save form from the sheet's scanned header (players/date/event/round/result).
  const saveDefaults = useMemo<Partial<SaveForm> | undefined>(() => {
    if (!isSheet || scan?.mode !== 'sheet') return undefined;
    const m = scan.sheetMeta;
    const d: Partial<SaveForm> = {};
    if (m?.white) d.white = m.white;
    if (m?.black) d.black = m.black;
    if (m?.event) d.event = m.event;
    if (m?.date) d.date = m.date;
    if (m?.round) d.round = m.round;
    const rmap: Record<string, Result> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½', '½-½': '½-½' };
    if (scan.result && rmap[scan.result]) d.result = rmap[scan.result];
    return Object.keys(d).length ? d : undefined;
  }, [isSheet, scan]);

  const sheetName = scan?.mode === 'sheet' && scan.sheetMeta?.white && scan.sheetMeta?.black
    ? `${scan.sheetMeta.white} vs ${scan.sheetMeta.black}` : '';

  const [sel, setSel] = useState(0);
  const [ply, setPly] = useState(0);
  const [title, setTitle] = useState(params.title || (isSheet ? (sheetName || 'Game review') : 'Position scan'));
  const [editing, setEditing] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [meta, setMeta] = useState<SaveForm | null>(null);

  const stripRef = useRef<ScrollView>(null);
  const chipX = useRef<number[]>([]);

  const line = lines[Math.min(sel, lines.length - 1)];
  const plies: Ply[] = line.plies;
  const positions = useMemo(() => computeLinePositions(startPos, plies), [startPos, plies]);
  const safePly = Math.min(ply, plies.length);
  const boardPos = positions[safePly];

  const isYourGame = line.badge === 'yourgame';

  // Full game review (sheet): grade every move Chess.com-style. Eval each position ONCE (depth 12),
  // cache it, then classify + roll up accuracy. The eval array also feeds the eval bar while
  // stepping, so we don't fire a second per-move analyze (which would clash with this loop).
  const sheetKey = useMemo(() => (isSheet ? sheetPlies.map((p) => p.san).join(' ') : ''), [isSheet, sheetPlies]);
  const [review, setReview] = useState<GameReview | null>(null);
  const [gameEvals, setGameEvals] = useState<number[] | null>(null);
  const [reviewPct, setReviewPct] = useState(0);
  const reviewingRef = useRef(false);

  function applyQuality(gr: GameReview) {
    setLines((prev) => prev.map((ln) => (ln.badge === 'yourgame'
      ? { ...ln, plies: ln.plies.map((p, i) => ({ ...p, quality: gr.quality[i] })) }
      : ln)));
  }

  useEffect(() => {
    if (!isSheet || sheetPlies.length === 0) { setReview(null); setGameEvals(null); return; }
    const cachedR = reviewCache.get(sheetKey);
    const cachedE = evalsCache.get(sheetKey);
    if (cachedR && cachedE) { setReview(cachedR); setGameEvals(cachedE); applyQuality(cachedR); return; }
    if (analyzing) return; // wait for the main analysis so the two don't fight over the engine
    let cancelled = false;
    reviewingRef.current = true;
    setReview(null); setGameEvals(null); setReviewPct(0);
    (async () => {
      const cps: number[] = [];
      const evals: PositionEval[] = [];
      for (let p = 0; p <= sheetPlies.length; p++) {
        if (cancelled) { reviewingRef.current = false; return; }
        try {
          const r = await analyze(fenAtPly(sheetPlies, p), { multipv: 1, depth: 12 });
          const l = r.lines[0];
          cps.push(l?.evalCp ?? 0);
          evals.push({ cp: l?.evalCp ?? 0, mate: l?.scoreMate });
        } catch { cps.push(0); evals.push({ cp: 0 }); }
        if (!cancelled) setReviewPct(Math.round((p / sheetPlies.length) * 100));
      }
      reviewingRef.current = false;
      if (cancelled) return;
      const gr = reviewGame(sheetPlies, evals);
      reviewCache.set(sheetKey, gr);
      evalsCache.set(sheetKey, cps);
      applyQuality(gr);
      setGameEvals(cps);
      setReview(gr);
    })();
    return () => { cancelled = true; reviewingRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSheet, sheetKey, analyzing]);

  // Eval bar while stepping the your-game line: use the cached per-position evals once the review
  // has run; before that, fall back to the move's stored eval. (No extra engine call.)
  const boardCp = isYourGame
    ? (gameEvals ? gameEvals[safePly] ?? 0 : (safePly > 0 ? line.plies[safePly - 1]?.evalCp ?? 0 : 15))
    : line.evalCp;

  const arrowMove = safePly > 0 ? plies[safePly - 1] : plies[0];
  const arrows = arrowMove ? [{ from: arrowMove.from, to: arrowMove.to, glow: sel === 0, color: C.sage, opacity: 0.9 }] : null;
  const lastMove = safePly > 0 ? plies[safePly - 1] : null;

  // Position scan: the engine's single best move + its eval + the side-to-move's win chance.
  const bestMove = !isSheet ? lines[0]?.plies?.[0]?.san : undefined;
  const bestCp = lines[0]?.evalCp ?? 0;
  const posTurn = posFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const winPct = Math.round(posTurn === 'w' ? whiteShare(bestCp) : 100 - whiteShare(bestCp));

  function selectLine(i: number) {
    if (i !== sel) { setSel(i); setPly(0); }
  }
  function goPly(p: number) {
    const np = Math.max(0, Math.min(plies.length, p));
    setPly(np);
    const x = chipX.current[np - 1];
    if (x != null) stripRef.current?.scrollTo({ x: Math.max(0, x - 120), animated: true });
  }

  function buildGame(form?: SaveForm | null): SavedGame {
    return {
      id: newGameId(), type: (isSheet ? 'S' : 'P') as 'S' | 'P', title: form?.title || title,
      event: form?.event || (isSheet ? undefined : 'Position scan'),
      site: form?.site, date: form?.date, round: form?.round,
      white: form?.white, black: form?.black, result: form?.result,
      plies: isSheet ? sheetPlies : [], startFen: isSheet ? STD_FEN : posFen,
    };
  }

  async function onSaveConfirm(form: SaveForm) {
    setMeta(form);
    if (form.title) setTitle(form.title);
    setShowSave(false);
    const savedAt = Date.now();
    const ok = await addGame({ ...buildGame(form), savedAt, dateSavedLabel: shortDate(savedAt) });
    toast(ok ? t('save.saved') : t('save.failed'));
  }
  async function exportPgn() {
    const ok = await sharePGN(buildGame(meta), isSheet ? 'chess-scan-game.pgn' : 'chess-scan-position.pgn');
    toast(ok ? t('gameReview.exported') : t('gameReview.exportFailed'));
  }
  async function share() {
    // Sheet → copy the game PGN (paste into Lichess); position → copy the FEN. The old sheet path
    // copied the title string, which was useless for sharing an actual game.
    if (isSheet) {
      await copyText(buildPGN(buildGame(meta)));
      toast(t('gameReview.pgnCopiedLichess'));
    } else {
      await copyText(posFen);
      toast(t('gameReview.fenCopied'));
    }
  }
  async function openLichess() {
    const how = await openInLichess(isSheet ? { game: buildGame(meta) } : { fen: posFen });
    if (how === 'pgn') toast(t('gameReview.pgnCopiedLichess'));
  }

  return (
    <Screen edges={{ top: true, bottom: false }}>
      {/* header */}
      <View className="flex-row items-center justify-between px-2 gap-1">
        <IconButton name="chevronLeft" label={t('common.back')} onPress={() => router.back()} />
        {editing ? (
          <TextInput
            autoFocus value={title} onChangeText={setTitle}
            onBlur={() => setEditing(false)} onSubmitEditing={() => setEditing(false)}
            className="flex-1 text-[15px] font-semibold text-center text-ink dark:text-ink-d border-b-2 border-sage"
          />
        ) : (
          <Pressable onPress={() => setEditing(true)} className="flex-1 flex-row items-center justify-center gap-1.5">
            <Text numberOfLines={1} className="text-[15px] font-semibold text-ink dark:text-ink-d">{title}</Text>
            <Icon name="pencil" size={12} color={sub(dark)} />
          </Pressable>
        )}
        <Pressable onPress={openLichess} hitSlop={8} accessibilityLabel={t('gameReview.openLichess')} className="w-9 h-9 items-center justify-center rounded-full active:bg-black/5 dark:active:bg-white/10">
          <Icon name="externalLink" size={19} color={C.sage} />
        </Pressable>
        <SettingsButton />
      </View>

      {/* board + eval bar */}
      <View className="flex-row items-center justify-center gap-2.5 px-3 pt-2">
        <EvalBar cp={boardCp} height={BOARD} dark={dark} />
        <Board position={boardPos} size={BOARD} arrows={arrows} dark={dark} lastMove={lastMove} />
      </View>

      {/* position scan: a clear "best move" callout — the answer the user came for */}
      {!isSheet && bestMove && (
        <View className="flex-row items-center justify-center gap-2 mt-2.5">
          <Text className="text-[12px] font-semibold uppercase text-sub dark:text-sub-d" style={{ letterSpacing: 0.6 }}>
            {t('gameReview.bestMove')}
          </Text>
          <View className="rounded-lg bg-sage px-2.5 py-1">
            <Text className="text-white text-[15px] font-bold" style={{ fontVariant: ['tabular-nums'] }}>{bestMove}</Text>
          </View>
          <Text className="text-[14px] font-bold" style={{ color: bestCp >= 0 ? C.sage : '#C2533F', fontVariant: ['tabular-nums'] }}>
            {analyzing ? '…' : fmtCp(bestCp)}
          </Text>
        </View>
      )}
      {!isSheet && bestMove && !analyzing && (
        <Text className="text-center text-[12px] text-sub dark:text-sub-d mt-1">
          {t('gameReview.winChance')}: {winPct}% ({posTurn === 'w' ? t('save.white') : t('save.black')})
        </Text>
      )}

      {/* sheet review: accuracy summary + key moments (Chess.com-style) */}
      {isSheet && (review || reviewPct > 0) && (
        <View className="px-4 mt-2.5">
          {review ? (
            <View className="rounded-2xl border border-line dark:border-line-d bg-card dark:bg-card-d px-4 py-3">
              <View className="flex-row items-center justify-between">
                <View className="items-center flex-1">
                  <Text className="text-[20px] font-extrabold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{review.whiteAccuracy}%</Text>
                  <Text className="text-[11px] text-sub dark:text-sub-d mt-0.5">{t('save.white')}</Text>
                </View>
                <Text className="text-[10px] font-bold uppercase text-sub dark:text-sub-d" style={{ letterSpacing: 0.5 }}>{t('gameReview.accuracy')}</Text>
                <View className="items-center flex-1">
                  <Text className="text-[20px] font-extrabold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{review.blackAccuracy}%</Text>
                  <Text className="text-[11px] text-sub dark:text-sub-d mt-0.5">{t('save.black')}</Text>
                </View>
              </View>
              {(() => {
                const tot = {
                  b: review.counts.white.blunder + review.counts.black.blunder,
                  m: review.counts.white.mistake + review.counts.black.mistake,
                  i: review.counts.white.inaccuracy + review.counts.black.inaccuracy,
                };
                return (tot.b || tot.m || tot.i) ? (
                  <View className="flex-row items-center justify-center gap-3 mt-2 flex-wrap">
                    {tot.b > 0 && <Text className="text-[12px] font-medium" style={{ color: '#C2533F' }}>● {t('gameReview.blunderN', { n: tot.b })}</Text>}
                    {tot.m > 0 && <Text className="text-[12px] font-medium text-amber">● {t('gameReview.mistakeN', { n: tot.m })}</Text>}
                    {tot.i > 0 && <Text className="text-[12px] text-sub dark:text-sub-d">● {t('gameReview.inaccuracyN', { n: tot.i })}</Text>}
                  </View>
                ) : null;
              })()}
              {review.keyMoments.length > 0 && (
                <View className="mt-2.5">
                  <Text className="text-[11px] font-semibold uppercase text-sub dark:text-sub-d mb-1.5" style={{ letterSpacing: 0.4 }}>{t('gameReview.keyMoments')}</Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {review.keyMoments.map((k) => {
                      const moveNo = Math.floor(k.ply / 2) + 1;
                      const isBlunder = k.quality === 'blunder';
                      return (
                        <Pressable key={k.ply} onPress={() => goPly(k.ply + 1)} className="px-2 py-1 rounded-lg border"
                          style={{ borderColor: isBlunder ? 'rgba(194,83,63,0.5)' : 'rgba(168,122,38,0.5)', backgroundColor: isBlunder ? 'rgba(194,83,63,0.12)' : 'rgba(168,122,38,0.12)' }}>
                          <Text className="text-[12px] font-semibold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>
                            {moveNo}{k.ply % 2 === 0 ? '.' : '…'}{k.san}{isBlunder ? '??' : '?'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          ) : (
            <Text className="text-center text-[12px] text-sub dark:text-sub-d">{t('gameReview.reviewing', { pct: reviewPct })}</Text>
          )}
        </View>
      )}

      {/* move strip + nav */}
      <View className="px-4 pt-2.5">
        <ScrollView ref={stripRef} horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1.5 py-0.5 px-1">
          {plies.map((p, i) => {
            const active = safePly === i + 1;
            const num = i % 2 === 0 ? `${i / 2 + 1}.` : '';
            return (
              <Pressable
                key={i} onLayout={(e) => { chipX.current[i] = e.nativeEvent.layout.x; }}
                onPress={() => goPly(i + 1)}
                style={!active && isSheet ? qualityStyle(p.quality) : undefined}
                className={'min-h-[32px] px-2.5 rounded-lg flex-row items-center gap-1 ' + qualityClasses(isSheet ? p.quality : undefined, active)}>
                {num ? <Text className={'text-[13px] ' + (active ? 'text-white/70' : 'text-ink/50 dark:text-ink-d/50')} style={{ fontVariant: ['tabular-nums'] }}>{num}</Text> : null}
                <Text className={'text-[13px] font-medium ' + (active ? 'text-white' : 'text-ink dark:text-ink-d')} style={{ fontVariant: ['tabular-nums'] }}>{p.san}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View className="flex-row items-center gap-2 mt-2">
          <NavBtn icon="skipBack" label="Start" onPress={() => goPly(0)} disabled={safePly === 0} />
          <NavBtn icon="chevronLeft" label="Prev" onPress={() => goPly(safePly - 1)} disabled={safePly === 0} />
          <NavBtn icon="chevronRight" label="Next" onPress={() => goPly(safePly + 1)} disabled={safePly === plies.length} />
          <NavBtn icon="skipForward" label="End" onPress={() => goPly(plies.length)} disabled={safePly === plies.length} />
        </View>
      </View>

      {/* multi-PV — with ≥2 lines the rows stretch to fill the panel evenly (no empty gap); a lone
          line stays compact (no ballooning). */}
      <View className="flex-1 px-4 pt-3 pb-3">
        {analyzing && (
          <View className="flex-row items-center gap-2 pb-2 px-1">
            <ActivityIndicator size="small" color={C.sage} />
            <Text className="text-[12px] text-sub dark:text-sub-d">{t('gameReview.analyzing')}</Text>
          </View>
        )}
        <View className={(lines.length >= 2 ? 'flex-1 ' : '') + 'rounded-[12px] overflow-hidden border border-line dark:border-line-d'}>
          {lines.map((l, i) => (
            <View key={i} className={(lines.length >= 2 ? 'flex-1 ' : '') + (i ? 'border-t border-[#F0EBE0] dark:border-[#23262b]' : '')}>
              <PVRow line={l} selected={sel === i} badge={i === 0 ? (l.badge || 'best') : null} onSelect={() => selectLine(i)} />
            </View>
          ))}
        </View>
      </View>

      {/* bottom actions */}
      <View className="px-4 flex-row gap-2 border-t border-line dark:border-line-d" style={{ paddingTop: 10, paddingBottom: insets.bottom + 10 }}>
        {isSheet ? (
          <>
            <ActionBtn icon="scan" label={t('gameReview.newScan')} onPress={() => router.push({ pathname: '/camera', params: { mode: 'sheet' } })} />
            <ActionBtn icon="bookmark" label={t('gameReview.save')} onPress={() => setShowSave(true)} />
            <ActionBtn icon="share" label={t('gameReview.share')} onPress={share} />
            <ActionBtn icon="fileDown" label={t('gameReview.exportPgn')} onPress={exportPgn} />
          </>
        ) : (
          <>
            <ActionBtn icon="scan" label={t('gameReview.newScan')} onPress={() => router.push({ pathname: '/camera', params: { mode: 'board' } })} />
            <ActionBtn icon="pencil" label={t('gameReview.edit')} onPress={() => router.push('/confirm-position')} />
            <ActionBtn icon="bookmark" label={t('gameReview.save')} onPress={() => setShowSave(true)} />
            <ActionBtn icon="share" label={t('gameReview.share')} onPress={share} />
          </>
        )}
      </View>

      <SaveGameDialog
        visible={showSave} isPosition={!isSheet} defaultTitle={title} defaults={saveDefaults}
        onSave={onSaveConfirm} onCancel={() => setShowSave(false)}
      />
    </Screen>
  );
}
