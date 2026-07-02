// Game Review — unified screen for position + sheet. Interactive multi-PV: tap a line to
// select it; the move strip + board step through that line. Ported from the prototype.

import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Board } from '@/components/Board';
import { EvalBar } from '@/components/EvalBar';
import { Icon, type IconName } from '@/components/Icon';
import { SaveGameDialog, type SaveForm } from '@/components/SaveGameDialog';
import { useApp } from '@/lib/AppContext';
import { upperCls } from '@/lib/i18n';
import { Chess } from 'chess.js';
import { computeLinePositions, evalForMover, fmtCp, fenToPos, posToFen, whiteShare } from '@/lib/board';
import { GAME_PLIES } from '@/lib/mockData';
import { sharePGN } from '@/lib/share';
import { playMoveSound } from '@/lib/sound';
import { openInLichess } from '@/lib/lichess';
import { openInChessCom } from '@/lib/chesscom';
import { useEngine } from '@/lib/engine/EngineProvider';
import { isNativeEngineAvailable } from '@/lib/engine/native';
import { reviewGame, type GameReview, type MoveQuality } from '@/lib/gameReview';
import { getScan } from '@/lib/scanStore';
import { fenAtPly } from '@/lib/validation';
import { addGame, newGameId, shortDate } from '@/lib/games';
import { noteSaveAndMaybeAskForReview } from '@/lib/rating';
import { STD_FEN, STARTING_FEN, SCAN_FEN, ENGINE_DEPTH } from '@/constants/chess';
import { C, ink, sub } from '@/constants/colors';
import type { MultiPVLine, Ply, Result, ReviewMode, SavedGame, Square } from '@/types/chess';

// Cache the (light) per-position evals that drive the eval bar, keyed by the move sequence — bounded
// so a long session of many distinct games can't grow it without limit; oldest key evicted first.
const REVIEW_CACHE_MAX = 16;
const evalsCache = new Map<string, number[]>();
const reviewCache = new Map<string, GameReview>();
// On-demand "better moves" per position (key: sheetKey + ply), so re-tapping a graded move is instant.
const betterCache = new Map<string, MultiPVLine[]>();
function cacheSet<V>(map: Map<string, V>, key: string, value: V) {
  if (!map.has(key) && map.size >= REVIEW_CACHE_MAX) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

// Eval of a terminal position WITHOUT calling the engine. A checkmate/stalemate has no legal move, so
// Stockfish prints no scored PV and a `go depth` search just hangs to its ~15s timeout — which made a
// whole-game review of a game ending in mate stall ~15s on the final ply (and mis-grade the mating
// move as a blunder, since its eval came back 0). Return the known eval directly: a mate is decisive
// (white-perspective ±10000, the side TO MOVE being the loser), any other game-over is a draw (0).
// null ⇒ the position has legal moves ⇒ search it normally.
function terminalEval(fen: string): number | null {
  let c: Chess;
  try { c = new Chess(fen); } catch { return null; }
  if (!c.isGameOver()) return null;
  if (c.isCheckmate()) return c.turn() === 'w' ? -10000 : 10000;
  return 0; // stalemate / insufficient material / other draw
}

function PVRow({ line, selected, badge, mover, onSelect }: {
  line: MultiPVLine; selected: boolean; badge: 'best' | 'yourgame' | null; mover: 'w' | 'b'; onSelect: () => void;
}) {
  const { dark, t, lang } = useApp();
  const cont = line.plies.slice(1, 9).map((p) => p.san).join(' ');
  // Show the eval from the side-to-move's (the player's) point of view, so a winning line reads
  // positive/green — consistent with the eval bar and the verdict.
  const cp = evalForMover(line.evalCp, mover);
  const evalPos = cp >= 0;
  return (
    <Pressable
      onPress={onSelect}
      className={'flex-1 justify-center px-3 py-3 border-l-[3px] ' +
        (selected ? 'bg-sage/10 border-sage' : 'bg-card dark:bg-card-d border-transparent')}>
      <View className="flex-row items-center gap-2.5">
        <Text className={'w-[44px] text-[14px] font-bold ' + (evalPos ? 'text-sage' : 'text-sub dark:text-sub-d')} style={{ fontVariant: ['tabular-nums'] }}>
          {fmtCp(cp)}
        </Text>
        {selected
          ? <View className="w-3 h-3 rounded-full bg-sage" />
          : <View className="w-3 h-3 rounded-full border-2 border-[#CFC6B4] dark:border-[#3a3d42]" />}
        <Icon name={selected ? 'chevronDown' : 'chevronRight'} size={15} color={selected ? C.sage : (dark ? '#5d6065' : '#B7AE9D')} />
        <Text className={'text-[15px] font-bold ' + (selected ? 'text-sage' : 'text-ink dark:text-ink-d')} style={{ fontVariant: ['tabular-nums'] }}>
          {line.plies[0]?.san}
        </Text>
        {badge === 'best' && <View className="ml-auto bg-sage/15 px-1.5 py-0.5 rounded"><Text className={'text-[10px] font-bold text-sage ' + upperCls(lang)}>{t('gameReview.best')}</Text></View>}
        {badge === 'yourgame' && <View className="ml-auto bg-amber/15 px-1.5 py-0.5 rounded"><Text className={'text-[10px] font-bold text-amber ' + upperCls(lang)}>{t('gameReview.yourGame')}</Text></View>}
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

// One destination in the Share sheet (Lichess / Chess.com). Tapping opens the board there.
function ShareRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { dark } = useApp();
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-3 px-2 py-3.5 rounded-xl active:bg-black/5 dark:active:bg-white/5">
      <View className="w-9 h-9 rounded-xl bg-sage/12 dark:bg-sage/20 items-center justify-center">
        <Icon name="globe" size={18} color={C.sage} />
      </View>
      <Text className="flex-1 text-[15px] font-semibold text-ink dark:text-ink-d">{label}</Text>
      <Icon name="externalLink" size={15} color={sub(dark)} />
    </Pressable>
  );
}

// Score-sheet move-analysis panel (native-graded). The selected move's grade and, for a flagged move,
// the engine's better moves — TAP one to preview it on the board. Summary + key moments live in a
// separate card above the move strip. Falls back to a hint when the move was fine.
function SheetGradePanel({ review, reviewPct, isBad, quality, playedSan, moverColor, betterMoves, previewIdx, onPreview }: {
  review: GameReview | null; reviewPct: number; isBad: boolean; quality: MoveQuality | undefined;
  playedSan: string; moverColor: 'w' | 'b'; betterMoves: MultiPVLine[] | null;
  previewIdx: number | null; onPreview: (i: number | null) => void;
}) {
  const { t, lang } = useApp();
  if (!review) {
    return (
      <View className="flex-1 justify-center rounded-[12px] border border-line dark:border-line-d bg-card dark:bg-card-d px-4 py-4">
        <View className="flex-row items-center gap-2">
          <ActivityIndicator size="small" color={C.sage} />
          <Text className="text-[12.5px] text-sub dark:text-sub-d">{t('gameReview.reviewing', { pct: reviewPct })}</Text>
        </View>
      </View>
    );
  }
  const qColor = quality === 'blunder' ? C.qual.blunder : quality === 'mistake' ? C.qual.mistake : C.qual.inaccuracy;
  const qLabel = quality === 'blunder' ? t('gameReview.qBlunder') : quality === 'mistake' ? t('gameReview.qMistake') : t('gameReview.qInaccuracy');
  return (
    <View className="flex-1 rounded-[12px] border border-line dark:border-line-d bg-card dark:bg-card-d px-4 py-3">
      {isBad ? (
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <View style={{ backgroundColor: qColor }} className="px-2 py-0.5 rounded">
              <Text className={'text-white text-[11px] font-bold ' + upperCls(lang)} style={{ letterSpacing: 0.4 }}>{qLabel}</Text>
            </View>
            <Text className="text-[13px] text-sub dark:text-sub-d">
              {t('gameReview.youPlayed')} <Text className="font-bold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{playedSan}</Text>
            </Text>
          </View>
          <Text className={'text-[11px] font-semibold text-sub dark:text-sub-d mt-2.5 mb-1 ' + upperCls(lang)} style={{ letterSpacing: 0.5 }}>{t('gameReview.betterMoves')}</Text>
          {betterMoves ? betterMoves.slice(0, 2).map((l, i) => {
            const active = previewIdx === i;
            // From the mover's side so a Black move's better option reads as better (green / +).
            const cp = evalForMover(l.evalCp, moverColor);
            return (
              <Pressable key={i} onPress={() => onPreview(active ? null : i)}
                className={'flex-1 flex-row items-center gap-2 py-1.5 px-2 rounded-lg ' + (active ? 'bg-sage/15 border border-sage/40' : 'border border-transparent active:bg-black/5 dark:active:bg-white/10')}>
                <View className="w-2 h-2 rounded-full bg-sage" />
                <Text className="text-[14px] font-bold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{l.plies[0]?.san}</Text>
                <Text numberOfLines={1} className="flex-1 text-[12px] text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>
                  {l.plies.slice(1, 5).map((p) => p.san).join(' ')}
                </Text>
                <Text className="text-[13px] font-bold" style={{ color: cp >= 0 ? C.sage : C.neg, fontVariant: ['tabular-nums'] }}>{fmtCp(cp)}</Text>
              </Pressable>
            );
          }) : (
            <View className="flex-row items-center gap-2 py-1">
              <ActivityIndicator size="small" color={C.sage} />
              <Text className="text-[12px] text-sub dark:text-sub-d">{t('gameReview.findingBetter')}</Text>
            </View>
          )}
          {previewIdx != null && <Text className="text-[11px] text-sage mt-1.5 text-center">{t('gameReview.previewHint')}</Text>}
        </View>
      ) : (
        <View className="flex-1 flex-row items-center justify-center gap-2">
          <Text className="flex-1 text-[12.5px] text-sub dark:text-sub-d text-center">
            {quality === 'best' || quality === 'good' ? t('gameReview.bestMovePlayed') : t('gameReview.gradeHint')}
          </Text>
        </View>
      )}
    </View>
  );
}

const BOARD = 300;

export default function Review() {
  const { t, dark, toast, profile, lang } = useApp();
  const params = useLocalSearchParams<{ mode?: string; title?: string; fen?: string }>();
  const mode: ReviewMode = params.mode === 'sheet' ? 'sheet' : 'position';
  const isSheet = mode === 'sheet';
  const insets = useSafeAreaInsets();
  const { analyze, stop } = useEngine();

  // Use the real scan when present (FEN for a position, recognized game for a sheet).
  const scan = useMemo(() => getScan(), []);
  const posFen = params.fen || (scan?.mode === 'position' ? scan.fen : undefined) || `${SCAN_FEN} w - - 0 1`;
  // A real sheet scan uses ITS plies (never the demo game) — confirm-sheet blocks an empty scan from
  // reaching here, so this only sees real games. The GAME_PLIES demo is used ONLY when there's no
  // sheet scan at all (deep-linking /review?mode=sheet without scanning).
  const sheetPlies: Ply[] = scan?.mode === 'sheet' ? (scan.plies ?? []) : GAME_PLIES;
  // The position a GAME starts from: the standard start for a score sheet, or the scanned mid-game FEN
  // for a "play forward" game (passed as params.fen). A full FEN (≥4 fields) so chess.js can load it.
  const gameStart = params.fen && params.fen.split(' ').length >= 4 ? params.fen : STARTING_FEN;

  const startPos = useMemo(() => fenToPos(isSheet ? gameStart : posFen), [isSheet, gameStart, posFen]);

  function initialLines(): MultiPVLine[] {
    // Position: start with a single EMPTY line (no moves) so the scanned board shows as-is until
    // the engine replies. The old mock lines belonged to a different position — applying their
    // moves to a real scan produced illegal boards (phantom queens/rooks).
    if (!isSheet) return [{ evalCp: 0, badge: 'best', plies: [] }];
    // Sheet: a single steppable "your game" line. Per-move alternatives come from the review pass's
    // precomputed lines — NOT static from-start lines, which were identical for every game and useless.
    return [{ evalCp: 0, badge: 'yourgame', plies: sheetPlies }];
  }

  const [lines, setLines] = useState<MultiPVLine[]>(initialLines);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLines(initialLines());
    setAnalyzing(true);
    (async () => {
      try {
        // Sheet: no from-start engine line — the eval bar + grades come from the per-move review
        // loop, and per-move alternatives are computed on demand. So skip the engine call here
        // (saves a search + lets the review loop start sooner).
        if (isSheet) return;
        // Terminal scanned position (checkmate/stalemate): the engine prints no scored PV and the
        // search would grind to its ~15s timeout. Resolve instantly with the known eval instead.
        const term = terminalEval(posFen);
        if (term !== null) { if (!cancelled) setLines([{ evalCp: term, badge: 'best', plies: [] }]); return; }
        // Skip the Lichess cloud lookup: a scanned position is almost never a famous one, so it just
        // misses (a wasted round-trip) — go straight to the local engine (native when linked).
        const res = await analyze(posFen, { multipv: 3, depth: ENGINE_DEPTH.scan, noCloud: true });
        if (cancelled || !res.lines.length) return;
        setLines(res.lines.slice(0, 3).map((l, i) => (i === 0 ? { ...l, badge: 'best' } : l)));
      } catch {
        /* keep the placeholder line */
      } finally {
        if (!cancelled) setAnalyzing(false);
      }
    })();
    return () => { cancelled = true; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, posFen]);

  // Prefill the Save form: from a re-opened saved game's stored metadata (so an edit preserves
  // event/site/round/players/result), else from a fresh sheet's scanned header.
  const saveDefaults = useMemo<Partial<SaveForm> | undefined>(() => {
    const rmap: Record<string, Result> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½', '½-½': '½-½' };
    const s = scan?.saved;
    if (s) {
      const d: Partial<SaveForm> = {};
      if (s.event) d.event = s.event;
      if (s.site) d.site = s.site;
      if (s.date) d.date = s.date;
      if (s.round) d.round = s.round;
      if (s.white) d.white = s.white;
      if (s.black) d.black = s.black;
      if (s.result && rmap[s.result]) d.result = rmap[s.result];
      return Object.keys(d).length ? d : undefined;
    }
    if (!isSheet || scan?.mode !== 'sheet') return undefined;
    const m = scan.sheetMeta;
    const d: Partial<SaveForm> = {};
    if (m?.white) d.white = m.white;
    if (m?.black) d.black = m.black;
    if (m?.event) d.event = m.event;
    if (m?.date) d.date = m.date;
    if (m?.round) d.round = m.round;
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
  const [showShare, setShowShare] = useState(false);
  const [meta, setMeta] = useState<SaveForm | null>(null);
  // Set when this review was opened from a SAVED game: re-saving UPDATES that game (same id) instead of
  // creating a duplicate. After the first save of a fresh scan we pin its new id here for the same reason.
  const [editId, setEditId] = useState<string | undefined>(scan?.editId);

  const stripRef = useRef<ScrollView>(null);
  const chipX = useRef<number[]>([]);

  const line = lines[Math.min(sel, lines.length - 1)];
  const plies: Ply[] = line.plies;
  const positions = useMemo(() => computeLinePositions(startPos, plies), [startPos, plies]);
  const safePly = Math.min(ply, plies.length);
  const boardPos = positions[safePly];

  const isYourGame = line.badge === 'yourgame';

  const sheetKey = useMemo(() => (isSheet ? sheetPlies.map((p) => p.san).join(' ') : ''), [isSheet, sheetPlies]);
  // Move-number labels for the game strip, derived from the start FEN's full-move count + side — a
  // play-forward game can start mid-game or on Black's move, so 1-based-white-first is wrong.
  const gameMoveLabels = useMemo(() => {
    const startNo = parseInt(gameStart.split(' ')[5] || '1', 10);
    const startWhite = gameStart.split(' ')[1] !== 'b';
    let mn = startNo;
    return sheetPlies.map((_, i) => {
      const white = startWhite ? i % 2 === 0 : i % 2 === 1;
      if (white) return `${mn}.`;
      const lbl = i === 0 ? `${mn}…` : '';
      mn += 1;
      return lbl;
    });
  }, [sheetPlies, gameStart]);
  // Position scan: number the engine's PV from the SCANNED position's side-to-move + move number, so a
  // Black-to-move position reads "1… Bd7  2. g4 …" (Black moved first) instead of "1. Bd7", which wrongly
  // labels Black's move as White's. Same logic as gameMoveLabels, but over the PV (plies) from posFen.
  const posMoveLabels = useMemo(() => {
    const startNo = parseInt(posFen.split(' ')[5] || '1', 10);
    const white0 = posFen.split(' ')[1] !== 'b';
    let mn = startNo;
    return plies.map((_, i) => {
      const white = white0 ? i % 2 === 0 : i % 2 === 1;
      if (white) return `${mn}.`;
      const lbl = i === 0 ? `${mn}…` : '';
      mn += 1;
      return lbl;
    });
  }, [plies, posFen]);
  const [gameEvals, setGameEvals] = useState<number[] | null>(null);
  const [gameReview, setGameReview] = useState<GameReview | null>(null);
  const [reviewPct, setReviewPct] = useState(0);
  const reviewingRef = useRef(false);
  // Whether to grade moves in-app: only with the native engine (deep + accurate). The old shallow
  // WASM pass mis-graded sound sacrifices, so without native we fall back to "Open in Lichess".
  const canGrade = isSheet && isNativeEngineAvailable();

  // Native grading pass: precompute EVERY ply's eval up front (depth 13). Fast on native, and it both
  // drives the eval bar and feeds move grading. NOT run without native — on the slow WASM engine,
  // grinding ~one search per ply for a whole game took ~a minute (the "stuck at 97%" you saw); there
  // the eval bar is filled lazily (below) and detailed analysis is handed to "Open in Lichess".
  useEffect(() => {
    if (!canGrade || sheetPlies.length === 0) { setGameEvals(null); setGameReview(null); return; }
    const cachedE = evalsCache.get(sheetKey);
    if (cachedE) { setGameEvals(cachedE); setGameReview(reviewCache.get(sheetKey) ?? null); return; }
    if (analyzing) return; // wait for the main analysis so the two don't fight over the engine
    let cancelled = false;
    reviewingRef.current = true;
    setGameEvals(null); setGameReview(null); setReviewPct(0);
    const startWhite = gameStart.split(' ')[1] !== 'b'; // ply 0 is White unless the start has Black to move
    (async () => {
      const cps: number[] = [];
      for (let p = 0; p <= sheetPlies.length; p++) {
        if (cancelled) { reviewingRef.current = false; return; }
        const fen = fenAtPly(sheetPlies, p, gameStart);
        const term = terminalEval(fen);
        if (term !== null) {
          // Checkmate/stalemate: skip the engine (it would hang ~15s on a position with no PV) and use
          // the known eval. This is the final ply of a decisive game — the common ~15s "stuck" case.
          cps.push(term);
        } else {
          try {
            // depth 11: native NNUE is strong enough to grade accurately here (no false blunders), and a
            // whole-game review is N sequential searches — a shallower-but-still-accurate depth keeps the
            // total wait down. (Position scan is a SINGLE search, so it can afford more depth.)
            // depth 11 for accurate grades. keepHash (every position after the first) keeps the engine's
            // transposition table warm across these consecutive same-game positions — their search trees
            // overlap heavily, so reusing the TT runs far fewer nodes. The real win is here, NOT in
            // lowering depth (which would dumb the grading down) or throttling threads (slower).
            const r = await analyze(fen, { multipv: 1, depth: ENGINE_DEPTH.grade, noCloud: true, keepHash: p > 0 });
            cps.push(r.lines[0]?.evalCp ?? 0);
          } catch { cps.push(0); }
        }
        if (cancelled) { reviewingRef.current = false; return; }
        setReviewPct(Math.round((p / sheetPlies.length) * 100));
        // Stream grades + eval bar in AS they compute (every couple plies) instead of all at the end,
        // so the review feels responsive — colours and counts fill in move-by-move while it works.
        if (p % 2 === 1 || p === sheetPlies.length) {
          setGameEvals([...cps]);
          setGameReview(reviewGame(sheetPlies, cps.map((cp) => ({ cp })), startWhite));
        }
        // Yield to the event loop each move. The native engine resolves its promise on a microtask, so
        // without this the whole-game review runs as ONE long task that starves macrotask timers (the
        // "Saved" toast's auto-dismiss fired ~10s late) and blocks taps. A real setTimeout(0) macrotask
        // breaks the loop into per-move chunks so timers and touches get serviced in between.
        await new Promise((r) => setTimeout(r, 0));
      }
      reviewingRef.current = false;
      if (cancelled) return;
      const review = reviewGame(sheetPlies, cps.map((cp) => ({ cp })), startWhite);
      cacheSet(evalsCache, sheetKey, cps);
      cacheSet(reviewCache, sheetKey, review);
      setGameEvals(cps);
      setGameReview(review);
    })();
    return () => { cancelled = true; reviewingRef.current = false; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canGrade, sheetKey, analyzing]);

  // WASM fallback (no native): eval ONLY the position you're looking at, on demand, so the eval bar
  // works while stepping without the whole-game grind. Cached per ply; reset when the game changes.
  const lazyRef = useRef<Map<number, number>>(new Map());
  const [, setLazyTick] = useState(0);
  useEffect(() => { lazyRef.current = new Map(); setLazyTick((n) => n + 1); }, [sheetKey]);
  useEffect(() => {
    if (!isSheet || canGrade || analyzing || sheetPlies.length === 0) return;
    if (lazyRef.current.has(safePly)) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await analyze(fenAtPly(sheetPlies, safePly, gameStart), { multipv: 1, depth: ENGINE_DEPTH.step, noCloud: true });
        if (cancelled) return;
        lazyRef.current.set(safePly, r.lines[0]?.evalCp ?? 0);
        setLazyTick((n) => n + 1);
      } catch { /* leave unset — eval bar uses the fallback below */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSheet, canGrade, analyzing, safePly, sheetKey]);

  // On-demand "better moves" for the currently-selected move when it was graded an inaccuracy/mistake/
  // blunder. One multipv-3 search on the position BEFORE that move; cached. Skipped while the eval pass
  // is still running (one engine, one search at a time) and for good moves (nothing better to show).
  const inspectedQuality: MoveQuality | undefined = isYourGame && safePly > 0 ? gameReview?.quality[safePly - 1] : undefined;
  const isBad = inspectedQuality === 'inaccuracy' || inspectedQuality === 'mistake' || inspectedQuality === 'blunder';
  const [betterMoves, setBetterMoves] = useState<MultiPVLine[] | null>(null);
  useEffect(() => {
    if (!canGrade || !isBad) { setBetterMoves(null); return; }
    const key = sheetKey + '#' + (safePly - 1);
    const cached = betterCache.get(key);
    if (cached) { setBetterMoves(cached); return; }
    if (reviewingRef.current) return; // don't fight the eval pass for the engine
    let cancelled = false;
    setBetterMoves(null);
    (async () => {
      try {
        const r = await analyze(fenAtPly(sheetPlies, safePly - 1, gameStart), { multipv: 3, depth: ENGINE_DEPTH.better, noCloud: true });
        if (cancelled) return;
        // Drop the move actually played from the "better moves" list — it's the move being graded, so
        // listing it as an alternative to itself is nonsensical (and was happening when it landed in
        // the engine's top 3). Filter at the source so preview indices stay aligned with the list.
        const played = plies[safePly - 1]?.san;
        const better = r.lines.filter((l) => l.plies[0]?.san !== played);
        cacheSet(betterCache, key, better);
        setBetterMoves(better);
      } catch { /* leave null — card shows the grade without alternatives */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canGrade, isBad, sheetKey, safePly]);

  // Eval bar while stepping the your-game line: native fills every ply up front (gameEvals); WASM
  // fills the current ply lazily (lazyRef). Fall back to the move's stored eval / a slight + before
  // either has a value, so the bar is never blank.
  const boardCp = isYourGame
    ? (gameEvals ? gameEvals[safePly] ?? 0
        : lazyRef.current.get(safePly) ?? (safePly > 0 ? line.plies[safePly - 1]?.evalCp ?? 0 : 15))
    : line.evalCp;

  const arrowMove = safePly > 0 ? plies[safePly - 1] : plies[0];
  const arrows = arrowMove ? [{ from: arrowMove.from, to: arrowMove.to, glow: sel === 0, color: C.sage, opacity: 0.9 }] : null;
  const lastMove = safePly > 0 ? plies[safePly - 1] : null;

  // Lichess-style: glow the checked king's square red. Detect check from the actual position via
  // chess.js, so it works whether you step INTO a check or scan a position that's already in check.
  // (baseTurn = the side moving at ply 0; turnNow = the side to move in the displayed position.)
  const baseTurn: 'w' | 'b' = (isSheet ? gameStart : posFen).split(' ')[1] === 'b' ? 'b' : 'w';
  const turnNow: 'w' | 'b' = safePly % 2 === 0 ? baseTurn : (baseTurn === 'w' ? 'b' : 'w');
  const checkSquare = useMemo<Square | null>(() => {
    try {
      const chess = new Chess(posToFen(boardPos, turnNow));
      if (!chess.inCheck()) return null;
      const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color === turnNow);
      return (king?.square as Square) ?? null;
    } catch { return null; }
  }, [boardPos, turnNow]);

  // Tapping a "better move" in the grade panel previews it ON THE BOARD: the move played from the
  // position BEFORE the move you're inspecting, with its arrow + its eval. Cleared when you navigate.
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  useEffect(() => { setPreviewIdx(null); }, [safePly, sheetKey]);
  const previewMove = previewIdx != null ? betterMoves?.[previewIdx]?.plies?.[0] : undefined;
  const previewBoard = useMemo(() => {
    if (!previewMove || safePly < 1) return null;
    const base = positions[safePly - 1];
    return base ? computeLinePositions(base, [previewMove])[1] ?? null : null;
  }, [previewMove, positions, safePly]);
  const displayBoard = previewBoard ?? boardPos;
  const displayArrows = previewMove
    ? [{ from: previewMove.from, to: previewMove.to, glow: true, color: C.sage, opacity: 0.95 }]
    : arrows;
  const displayCp = previewIdx != null ? betterMoves?.[previewIdx]?.evalCp ?? boardCp : boardCp;
  const displayCheck = previewMove ? null : checkSquare;
  const displayLast = previewMove ? null : lastMove;

  // Position scan: the engine's single best move + its eval + the side-to-move's win chance.
  const bestMove = !isSheet ? lines[0]?.plies?.[0]?.san : undefined;
  const bestCp = lines[0]?.evalCp ?? 0;
  const posTurn = posFen.split(' ')[1] === 'b' ? 'b' : 'w';
  // The number + its colour read from the side-to-move's point of view (matches the eval bar/verdict).
  const bestCpView = evalForMover(bestCp, posTurn);
  const winPct = Math.round(posTurn === 'w' ? whiteShare(bestCp) : 100 - whiteShare(bestCp));
  // Plain-language read of the position from the side-to-move's (the user's) point of view — so a
  // glance tells you the opponent just blundered (you're now winning) even from a single photo.
  const verdict = winPct >= 80 ? { key: 'verdict.winning', color: C.sage }
    : winPct >= 60 ? { key: 'verdict.better', color: C.sage }
    : winPct >= 40 ? { key: 'verdict.equal', color: sub(dark) }
    : winPct >= 20 ? { key: 'verdict.worse', color: C.amber }
    : { key: 'verdict.losing', color: C.neg };

  function selectLine(i: number) {
    if (i !== sel) { setSel(i); setPly(0); }
  }
  function goPly(p: number) {
    const np = Math.max(0, Math.min(plies.length, p));
    if (np !== safePly && np >= 1) playMoveSound(plies[np - 1]?.san); // sound for the move stepped onto
    setPly(np);
    const x = chipX.current[np - 1];
    if (x != null) stripRef.current?.scrollTo({ x: Math.max(0, x - 120), animated: true });
  }

  function buildGame(form?: Partial<SaveForm> | null): SavedGame {
    return {
      id: newGameId(), type: (isSheet ? 'S' : 'P') as 'S' | 'P', title: form?.title || title,
      event: form?.event || (isSheet ? undefined : 'Position scan'),
      site: form?.site, date: form?.date, round: form?.round,
      white: form?.white, black: form?.black, result: form?.result,
      plies: isSheet ? sheetPlies : [], startFen: isSheet ? gameStart : posFen,
    };
  }

  async function onSaveConfirm(form: SaveForm) {
    setMeta(form);
    if (form.title) setTitle(form.title);
    setShowSave(false);
    // Reuse the id when editing a saved game (or after this scan's first save) so addGame UPDATES it
    // rather than adding a duplicate every time the user re-saves.
    const isNewSave = !editId;
    const id = editId ?? newGameId();
    if (!editId) setEditId(id);
    const savedAt = Date.now();
    const ok = await addGame({ ...buildGame(form), id, savedAt, dateSavedLabel: shortDate(savedAt) });
    toast(ok ? t('save.saved') : t('save.failed'));
    // A successful first save is a strong "this was useful" signal → the right moment to (maybe) ask
    // for an App Store rating. Only on genuinely new saves, never on re-saves/edits. Fire-and-forget.
    if (ok && isNewSave) void noteSaveAndMaybeAskForReview();
  }
  async function exportPgn() {
    const ok = await sharePGN(buildGame(meta ?? saveDefaults), isSheet ? 'chesscopilot-game.pgn' : 'chesscopilot-position.pgn');
    toast(ok ? t('gameReview.exported') : t('gameReview.exportFailed'));
  }
  async function openLichess() {
    setShowShare(false);
    // Sheet → the Import API takes a moment; let the user know the tap registered.
    if (isSheet) toast(t('gameReview.openingLichess'));
    const how = await openInLichess(isSheet ? { game: buildGame(meta ?? saveDefaults) } : { fen: posFen });
    if (how === 'pgn') toast(t('gameReview.pgnCopiedLichess'));
  }
  async function openChesscom() {
    setShowShare(false);
    const how = await openInChessCom(isSheet ? { game: buildGame(meta ?? saveDefaults) } : { fen: posFen });
    if (how === 'pgn') toast(t('gameReview.pgnCopiedChesscom'));
  }
  function newScan(scanMode: 'sheet' | 'board') {
    // Collapse the scan pipeline (camera → confirm → review) back to home before opening a fresh
    // scan. Without this, each "New scan" pushes a whole new pipeline on top of the old one (every
    // screen pins images + the engine consumer), so repeated scans creep toward an OOM. Back from
    // the new camera lands on home, as expected.
    if (router.canDismiss()) router.dismissAll();
    router.push({ pathname: '/camera', params: { mode: scanMode } });
  }
  // Review is a terminal/result screen: the leading nav goes straight Home (both flows), dismissing the
  // whole capture funnel beneath it. Explicit so it's reliable from any entry (scan funnel, saved game).
  function goHome() {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/home');
  }

  return (
    <Screen edges={{ top: true, bottom: false }}>
      {/* header */}
      <View className="flex-row items-center justify-between px-2 gap-1">
        <Pressable
          onPress={goHome}
          accessibilityRole="button"
          accessibilityLabel={t('common.home')}
          hitSlop={8}
          className="flex-row items-center h-11 pr-2 rounded-full active:bg-black/5 dark:active:bg-white/10"
        >
          <Icon name="chevronLeft" size={22} color={ink(dark)} />
          <Text className="text-[15px] font-medium text-ink dark:text-ink-d">{t('common.home')}</Text>
        </Pressable>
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
        <SettingsButton />
      </View>

      {/* board + eval bar (shows the tapped better-move preview when one is active) */}
      <View className="flex-row items-center justify-center gap-2.5 px-3 pt-2">
        <EvalBar cp={displayCp} height={BOARD} dark={dark} flip={baseTurn === 'b'} />
        <Board position={displayBoard} size={BOARD} arrows={displayArrows} dark={dark} lastMove={displayLast} check={displayCheck} flip={baseTurn === 'b'} />
      </View>

      {/* position scan: a clear "best move" callout — the answer the user came for */}
      {!isSheet && bestMove && (
        <View className="flex-row items-center justify-center gap-2 mt-2.5">
          <Text className={'text-[12px] font-semibold text-sub dark:text-sub-d ' + upperCls(lang)} style={{ letterSpacing: 0.6 }}>
            {t('gameReview.bestMove')}
          </Text>
          <View className="rounded-lg bg-sage px-2.5 py-1">
            <Text className="text-white text-[15px] font-bold" style={{ fontVariant: ['tabular-nums'] }}>{bestMove}</Text>
          </View>
          <Text className="text-[14px] font-bold" style={{ color: bestCpView >= 0 ? C.sage : C.neg, fontVariant: ['tabular-nums'] }}>
            {analyzing ? '…' : fmtCp(bestCpView)}
          </Text>
        </View>
      )}
      {!isSheet && bestMove && !analyzing && (
        <View className="flex-row items-center justify-center gap-2 mt-1.5">
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: verdict.color }} />
          <Text className="text-[13.5px] font-bold" style={{ color: verdict.color }}>{t(verdict.key)}</Text>
        </View>
      )}
      {/* play forward from this position without re-scanning */}
      {!isSheet && (
        <View className="px-4 mt-3">
          <Pressable
            onPress={() => router.push({ pathname: '/play', params: { fen: posFen, title } })}
            className="h-11 rounded-2xl flex-row items-center justify-center gap-1.5 bg-sage active:opacity-90">
            <Icon name="play" size={16} color="#FFFFFF" />
            <Text className="text-white text-[14px] font-semibold">{t('play.entry')}</Text>
          </Pressable>
        </View>
      )}

      {/* sheet WASM fallback (no native): a small progress line while the lazy eval bar catches up.
          Detailed move-by-move analysis is handed off to Lichess via the button below. */}
      {isSheet && !canGrade && reviewPct > 0 && !gameEvals && (
        <Text className="text-center text-[12px] text-sub dark:text-sub-d px-4 mt-2.5">{t('gameReview.reviewing', { pct: reviewPct })}</Text>
      )}

      {/* sheet grading summary + key moments (native). Tap a key moment to jump to that move. */}
      {canGrade && gameReview && (() => {
        const cc = gameReview.counts;
        const tot = {
          b: cc.white.blunder + cc.black.blunder,
          m: cc.white.mistake + cc.black.mistake,
          i: cc.white.inaccuracy + cc.black.inaccuracy,
        };
        if (!tot.b && !tot.m && !tot.i && gameReview.keyMoments.length === 0) return null;
        return (
          <View className="px-4 mt-2.5">
            <View className="rounded-2xl border border-line dark:border-line-d bg-card dark:bg-card-d px-4 py-2.5">
              <View className="flex-row items-center justify-center gap-3 flex-wrap">
                <Text className="text-[12.5px] font-medium" style={{ color: tot.b ? C.qual.blunder : sub(dark) }}>● {t('gameReview.blunderN', { n: tot.b })}</Text>
                <Text className="text-[12.5px] font-medium" style={{ color: tot.m ? C.qual.mistake : sub(dark) }}>● {t('gameReview.mistakeN', { n: tot.m })}</Text>
                <Text className="text-[12.5px] font-medium" style={{ color: tot.i ? C.qual.inaccuracy : sub(dark) }}>● {t('gameReview.inaccuracyN', { n: tot.i })}</Text>
              </View>
              {gameReview.keyMoments.length > 0 && (
                <View className="mt-2">
                  <Text className={'text-[11px] font-semibold text-sub dark:text-sub-d mb-1.5 ' + upperCls(lang)} style={{ letterSpacing: 0.4 }}>{t('gameReview.keyMoments')}</Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {gameReview.keyMoments.map((k) => {
                      const moveNo = Math.floor(k.ply / 2) + 1;
                      const isBl = k.quality === 'blunder';
                      return (
                        <Pressable key={k.ply} onPress={() => goPly(k.ply + 1)} className="px-2 py-1 rounded-lg border"
                          style={{ borderColor: isBl ? 'rgba(194,83,63,0.5)' : 'rgba(219,122,51,0.5)', backgroundColor: isBl ? 'rgba(194,83,63,0.12)' : 'rgba(219,122,51,0.12)' }}>
                          <Text className="text-[12px] font-semibold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>
                            {moveNo}{k.ply % 2 === 0 ? '.' : '…'}{k.san}{isBl ? '??' : '?'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          </View>
        );
      })()}

      {/* native grading still in flight — grades stream in, this shows how far along */}
      {canGrade && reviewPct > 0 && reviewPct < 100 && (
        <Text className="text-center text-[11.5px] text-sub dark:text-sub-d mt-1.5">{t('gameReview.reviewing', { pct: reviewPct })}</Text>
      )}

      {/* move strip + nav */}
      <View className="px-4 pt-2.5">
        <ScrollView ref={stripRef} horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1.5 py-0.5 px-1">
          {plies.map((p, i) => {
            const active = safePly === i + 1;
            const num = isSheet ? (gameMoveLabels[i] ?? '') : (posMoveLabels[i] ?? '');
            // Only flag the moves that cost something (inaccuracy/mistake/blunder) with a colored dot —
            // best/good stay neutral so the strip isn't a rainbow (a prior round felt over-coloured).
            const q = isYourGame ? gameReview?.quality[i] : undefined;
            const qColor = q === 'blunder' ? C.qual.blunder : q === 'mistake' ? C.qual.mistake : q === 'inaccuracy' ? C.qual.inaccuracy : null;
            return (
              <Pressable
                key={i} onLayout={(e) => { chipX.current[i] = e.nativeEvent.layout.x; }}
                onPress={() => goPly(i + 1)}
                className={'min-h-[32px] px-2.5 rounded-lg flex-row items-center gap-1 border ' +
                  (active ? 'bg-sage border-sage' : 'bg-card dark:bg-card-d border-line dark:border-line-d')}
                style={!active && qColor ? { borderColor: qColor } : undefined}>
                {num ? <Text className={'text-[13px] ' + (active ? 'text-white/70' : 'text-ink/50 dark:text-ink-d/50')} style={{ fontVariant: ['tabular-nums'] }}>{num}</Text> : null}
                <Text className={'text-[13px] font-medium ' + (active ? 'text-white' : 'text-ink dark:text-ink-d')} style={{ fontVariant: ['tabular-nums'] }}>
                  {p.san}
                </Text>
                {qColor ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: active ? '#FFFFFF' : qColor }} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <View className="flex-row items-center gap-2 mt-2">
          <NavBtn icon="skipBack" label={t('gameReview.navStart')} onPress={() => goPly(0)} disabled={safePly === 0} />
          <NavBtn icon="chevronLeft" label={t('gameReview.navPrev')} onPress={() => goPly(safePly - 1)} disabled={safePly === 0} />
          <NavBtn icon="chevronRight" label={t('gameReview.navNext')} onPress={() => goPly(safePly + 1)} disabled={safePly === plies.length} />
          <NavBtn icon="skipForward" label={t('gameReview.navEnd')} onPress={() => goPly(plies.length)} disabled={safePly === plies.length} />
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
        {isSheet ? (
          canGrade ? (
            <SheetGradePanel
              review={gameReview} reviewPct={reviewPct} isBad={isBad} quality={inspectedQuality}
              playedSan={safePly > 0 ? plies[safePly - 1]?.san ?? '' : ''}
              moverColor={(safePly - 1) % 2 === 0 ? baseTurn : (baseTurn === 'w' ? 'b' : 'w')}
              betterMoves={betterMoves}
              previewIdx={previewIdx} onPreview={setPreviewIdx}
            />
          ) : (
            <Pressable onPress={openLichess} className="rounded-[12px] border border-line dark:border-line-d bg-card dark:bg-card-d px-4 py-4 flex-row items-center gap-3 active:opacity-80">
              <Icon name="externalLink" size={20} color={C.sage} />
              <View className="flex-1">
                <Text className="text-[14px] font-semibold text-ink dark:text-ink-d">{t('gameReview.analyzeOnLichess')}</Text>
                <Text className="text-[12.5px] text-sub dark:text-sub-d mt-0.5">{t('gameReview.analyzeOnLichessSub')}</Text>
              </View>
              <Icon name="chevronRight" size={18} color={sub(dark)} />
            </Pressable>
          )
        ) : (
          <View className={(lines.length >= 2 ? 'flex-1 ' : '') + 'rounded-[12px] overflow-hidden border border-line dark:border-line-d'}>
            {lines.map((l, i) => (
              <View key={i} className={(lines.length >= 2 ? 'flex-1 ' : '') + (i ? 'border-t border-[#F0EBE0] dark:border-[#23262b]' : '')}>
                <PVRow line={l} selected={sel === i} badge={i === 0 ? (l.badge || 'best') : null} mover={posTurn} onSelect={() => selectLine(i)} />
              </View>
            ))}
          </View>
        )}
      </View>

      {/* bottom actions */}
      <View className="px-4 flex-row gap-2 border-t border-line dark:border-line-d" style={{ paddingTop: 10, paddingBottom: insets.bottom + 10 }}>
        {isSheet ? (
          <>
            <ActionBtn icon="scan" label={t('gameReview.newScan')} onPress={() => newScan('sheet')} />
            <ActionBtn icon="fileDown" label={t('gameReview.exportPgn')} onPress={exportPgn} />
            <ActionBtn icon="share" label={t('gameReview.share')} onPress={() => setShowShare(true)} />
            <ActionBtn icon="bookmark" label={t('gameReview.save')} onPress={() => setShowSave(true)} />
          </>
        ) : (
          <>
            <ActionBtn icon="scan" label={t('gameReview.newScan')} onPress={() => newScan('board')} />
            <ActionBtn icon="pencil" label={t('gameReview.edit')} onPress={() => { if (router.canDismiss()) router.dismissAll(); router.push('/confirm-position'); }} />
            <ActionBtn icon="share" label={t('gameReview.share')} onPress={() => setShowShare(true)} />
            <ActionBtn icon="bookmark" label={t('gameReview.save')} onPress={() => setShowSave(true)} />
          </>
        )}
      </View>

      <SaveGameDialog
        visible={showSave} isPosition={!isSheet} defaultTitle={title} defaults={saveDefaults}
        onSave={onSaveConfirm} onCancel={() => setShowSave(false)}
      />

      {/* Share sheet — pick a destination; each opens the current board (position) or moves (sheet)
          on that site, exactly like the old single Lichess button did. */}
      <Modal visible={showShare} transparent animationType="slide" onRequestClose={() => setShowShare(false)}>
        <Pressable className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={() => setShowShare(false)}>
          <Pressable
            className="rounded-t-[22px] bg-bg dark:bg-bg-d border-t border-line dark:border-line-d px-5 pt-3"
            style={{ paddingBottom: insets.bottom + 12 }}
            onPress={() => {}}>
            <View className="w-9 h-1 rounded-full bg-[#D8CFC0] dark:bg-[#33373c] self-center mb-3" />
            <Text className="text-[13px] font-semibold text-sub dark:text-sub-d px-2 mb-1">{t('gameReview.shareTitle')}</Text>
            <ShareRow label={t('gameReview.lichess')} onPress={openLichess} />
            <ShareRow label={t('gameReview.chesscom')} onPress={openChesscom} />
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
