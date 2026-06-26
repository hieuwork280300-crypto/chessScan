// Play forward from a scanned position — "Đi tiếp từ đây". A focused, interactive board: tap to play
// any legal move (yours or the opponent's), or one-tap the engine's suggestion, and the engine
// re-analyses each new position. Keeps continuity for an ongoing OTB game without re-scanning. The
// played continuation can be saved/exported as a game (scanned FEN = start, your moves = the line).

import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Chess, type Move as CjsMove, type Square as CjsSquare } from 'chess.js';

import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Board } from '@/components/Board';
import { EvalBar } from '@/components/EvalBar';
import { Icon, type IconName } from '@/components/Icon';
import { SaveGameDialog, type SaveForm } from '@/components/SaveGameDialog';
import { useApp } from '@/lib/AppContext';
import { upperCls } from '@/lib/i18n';
import { fenToPos, fmtCp, whiteShare } from '@/lib/board';
import { sharePGN } from '@/lib/share';
import { playMoveSound } from '@/lib/sound';
import { useEngine } from '@/lib/engine/EngineProvider';
import { addGame, newGameId, shortDate } from '@/lib/games';
import { STARTING_FEN, ENGINE_DEPTH } from '@/constants/chess';
import { C, ink, sub } from '@/constants/colors';
import type { Color, Ply, Result, SavedGame, Square } from '@/types/chess';

const BOARD = 320;

// Build a rich Ply (castling rook + en-passant capture) from a chess.js move, so a saved game replays
// correctly from the start FEN — same shape uciPvToPlies produces for engine lines.
function moveToPly(mv: CjsMove): Ply {
  const ply: Ply = { from: mv.from as Square, to: mv.to as Square, san: mv.san, color: mv.color as Color };
  if (mv.promotion) ply.promotion = mv.promotion;
  if (mv.flags.includes('e')) ply.remove = (mv.to[0] + mv.from[1]) as Square;
  if (mv.flags.includes('k')) ply.rook = mv.color === 'w' ? ['h1', 'f1'] : ['h8', 'f8'];
  if (mv.flags.includes('q')) ply.rook = mv.color === 'w' ? ['a1', 'd1'] : ['a8', 'd8'];
  return ply;
}

function CtrlBtn({ icon, label, onPress, disabled, tone }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; tone?: 'sage' }) {
  const { dark } = useApp();
  const sage = tone === 'sage';
  return (
    <Pressable
      onPress={onPress} disabled={disabled}
      className={'flex-1 h-11 rounded-2xl items-center justify-center border ' +
        (sage ? 'bg-sage border-sage' : 'bg-card dark:bg-card-d border-line dark:border-line-d')}
      style={{ opacity: disabled ? 0.35 : 1 }}>
      <Icon name={icon} size={17} color={sage ? '#FFFFFF' : ink(dark)} />
      <Text className={'text-[10px] font-medium ' + (sage ? 'text-white' : 'text-ink dark:text-ink-d')}>{label}</Text>
    </Pressable>
  );
}

const PROMO: { p: 'q' | 'r' | 'b' | 'n'; label: string }[] = [
  { p: 'q', label: 'Q' }, { p: 'r', label: 'R' }, { p: 'b', label: 'B' }, { p: 'n', label: 'N' },
];

export default function Play() {
  const params = useLocalSearchParams<{ fen?: string; title?: string; moves?: string }>();
  const initialFen = params.fen && params.fen.split(' ').length >= 4 ? params.fen : STARTING_FEN;
  const { t, dark, toast, lang } = useApp();
  const insets = useSafeAreaInsets();
  const { analyze, stop } = useEngine();

  // Resume a saved game: replay the comma-separated SAN moves from the start FEN to rebuild the
  // position + move list, so you continue from where you left off (and a re-save keeps every move).
  const init = useMemo(() => {
    let chess: Chess;
    try { chess = new Chess(initialFen); } catch { chess = new Chess(); }
    const ps: Ply[] = [];
    for (const san of (params.moves ? params.moves.split(',') : []).filter(Boolean)) {
      try { const mv = chess.move(san); if (!mv) break; ps.push(moveToPly(mv)); } catch { break; }
    }
    return { chess, plies: ps, fen: chess.fen() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chessRef = useRef<Chess>(init.chess);
  const [fen, setFen] = useState(init.fen);
  const [plies, setPlies] = useState<Ply[]>(init.plies);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);

  const [lines, setLines] = useState(() => [] as { evalCp: number; plies: Ply[] }[]);
  const [analyzing, setAnalyzing] = useState(false);
  // Which suggestion is being PREVIEWED (its move shown as the board arrow). Tapping a row previews;
  // only the row's ▶ icon actually plays it — so you can eyeball all 3 before committing. null = best.
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  // Reviewing a PAST position: tap a move chip to jump the board there (read-only), like the analysis
  // screen. null = live (current end). Any live action (commit/takeback/reset) returns to live.
  const [reviewIdx, setReviewIdx] = useState<number | null>(null);

  const [title, setTitle] = useState(params.title || 'Position scan');
  const [showSave, setShowSave] = useState(false);

  const stripRef = useRef<ScrollView>(null);
  const chess = chessRef.current;
  const turn: Color = useMemo(() => (fen.split(' ')[1] === 'b' ? 'b' : 'w'), [fen]);
  // Your side = whoever was to move in the scanned position (you scan to get YOUR move). On your turn
  // we suggest a move (arrow + list); on the opponent's turn we don't — you just tap in what they
  // actually played (they won't follow the engine).
  const userColor: Color = useMemo(() => (initialFen.split(' ')[1] === 'b' ? 'b' : 'w'), [initialFen]);
  const isUserTurn = turn === userColor;
  const gameOver = useMemo(() => chess.isGameOver(), [fen]); // eslint-disable-line react-hooks/exhaustive-deps
  const toUserCp = (cp: number) => (userColor === 'w' ? cp : -cp); // engine cp is White-relative → show YOURS

  // Reviewing a past move: jump the board to that historical position (read-only), like the review
  // screen. Replayed from the start FEN so it's exact regardless of the live instance. Live actions exit.
  const reviewFen = useMemo(() => {
    if (reviewIdx == null) return null;
    try {
      const c = new Chess(initialFen);
      for (let i = 0; i <= reviewIdx && i < plies.length; i++) {
        const p = plies[i]; c.move({ from: p.from as CjsSquare, to: p.to as CjsSquare, promotion: p.promotion });
      }
      return c.fen();
    } catch { return null; }
  }, [reviewIdx, plies, initialFen]);
  const reviewing = reviewFen != null;
  const reviewMove = reviewing && reviewIdx != null && plies[reviewIdx]
    ? { from: plies[reviewIdx].from, to: plies[reviewIdx].to } : null;
  const displayPos = useMemo(() => fenToPos(reviewing ? (reviewFen as string) : fen), [reviewing, reviewFen, fen]);

  // Re-analyse on every new position (single search — fast like a position scan). Engine suggests for
  // whoever is to move, so it helps you both pick your move and anticipate the opponent's.
  useEffect(() => {
    // Terminal position (checkmate / stalemate / draw) → no move to suggest. And a `go depth` on a
    // position with no legal move never prints a scored PV, so the search would hang to its 15s timeout
    // (a wasted ~16s wait + a misleading "analyzing" 🔥). Skip the engine entirely, like the review does.
    if (gameOver) { setLines([]); setAnalyzing(false); setPreviewIdx(null); return; }
    let cancelled = false;
    setLines([]); setAnalyzing(true); setPreviewIdx(null);
    (async () => {
      try {
        const res = await analyze(fen, { multipv: 3, depth: ENGINE_DEPTH.play, noCloud: true });
        if (cancelled || !res.lines.length) return;
        setLines(res.lines.slice(0, 3).map((l) => ({ evalCp: l.evalCp, plies: l.plies })));
      } catch { /* keep empty — board still usable */ } finally {
        if (!cancelled) setAnalyzing(false);
      }
    })();
    return () => { cancelled = true; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen]);

  // Legal destination squares for the selected piece (drives the board highlight).
  const dests = useMemo<Square[]>(() => {
    if (!selected) return [];
    try { return (chess.moves({ square: selected as CjsSquare, verbose: true }) as CjsMove[]).map((m) => m.to as Square); }
    catch { return []; }
  }, [selected, fen]); // eslint-disable-line react-hooks/exhaustive-deps

  function commit(from: Square, to: Square, promotion?: string) {
    let mv: CjsMove | null = null;
    try { mv = chess.move({ from: from as CjsSquare, to: to as CjsSquare, promotion }); } catch { mv = null; }
    if (!mv) return;
    setPlies((p) => [...p, moveToPly(mv as CjsMove)]);
    setFen(chess.fen());
    setSelected(null); setPromo(null); setReviewIdx(null);
    playMoveSound(mv.san);
    requestAnimationFrame(() => stripRef.current?.scrollToEnd({ animated: true }));
  }

  function onSquare(sq: Square) {
    if (gameOver || promo) return;
    if (selected) {
      if (sq === selected) { setSelected(null); return; }
      const legal = (() => { try { return chess.moves({ square: selected as CjsSquare, verbose: true }) as CjsMove[]; } catch { return []; } })();
      const matches = legal.filter((m) => m.to === sq);
      if (matches.length) {
        if (matches.some((m) => m.promotion)) { setPromo({ from: selected, to: sq }); return; }
        commit(selected, sq);
        return;
      }
      const pc = chess.get(sq as CjsSquare);
      setSelected(pc && pc.color === turn ? sq : null);
      return;
    }
    const pc = chess.get(sq as CjsSquare);
    if (pc && pc.color === turn) setSelected(sq);
  }

  function playSuggested() {
    const best = lines[0]?.plies?.[0];
    if (!best) return;
    commit(best.from, best.to, best.promotion);
  }
  function takeback() {
    const undone = chess.undo();
    if (!undone) return;
    setPlies((p) => p.slice(0, -1));
    setFen(chess.fen());
    setSelected(null); setPromo(null); setReviewIdx(null);
  }
  function reset() {
    chessRef.current = new Chess(initialFen);
    setFen(initialFen); setPlies([]); setSelected(null); setPromo(null); setReviewIdx(null);
  }

  function buildGame(form?: SaveForm | null): SavedGame {
    // Record the actual result only when the game has truly ended: checkmate → the mated side loses,
    // stalemate/draw → ½. An eval advantage alone is NOT a result.
    const autoResult: Result | undefined = !gameOver ? undefined
      : chess.isCheckmate() ? (turn === 'w' ? '0-1' : '1-0')
      : '½-½';
    return {
      id: newGameId(), type: 'P', title: form?.title || title,
      event: form?.event || 'Position scan', site: form?.site, date: form?.date, round: form?.round,
      white: form?.white, black: form?.black, result: form?.result || autoResult,
      startFen: initialFen, plies,
    };
  }
  async function onSaveConfirm(form: SaveForm) {
    if (form.title) setTitle(form.title);
    setShowSave(false);
    const savedAt = Date.now();
    const ok = await addGame({ ...buildGame(form), savedAt, dateSavedLabel: shortDate(savedAt) });
    toast(ok ? t('save.saved') : t('save.failed'));
  }
  async function exportPgn() {
    const ok = await sharePGN(buildGame(), 'chesscopilot-game.pgn');
    toast(ok ? t('gameReview.exported') : t('gameReview.exportFailed'));
  }

  // Check glow + last move + the engine's suggested-move arrow for the side to move.
  const checkSquare = useMemo<Square | null>(() => {
    try {
      if (!chess.inCheck()) return null;
      const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color === turn);
      return (king?.square as Square) ?? null;
    } catch { return null; }
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastPly = plies[plies.length - 1];
  const lastMove = lastPly ? { from: lastPly.from, to: lastPly.to } : null;
  const best = lines[0]?.plies?.[0];
  // The board arrow shows the PREVIEWED suggestion (or the best by default), so tapping a row lets you
  // eyeball that move without playing it.
  const arrowIdx = previewIdx ?? 0;
  const arrowMove = lines[arrowIdx]?.plies?.[0];
  const arrows = arrowMove ? [{ from: arrowMove.from, to: arrowMove.to, glow: true, color: C.sage, opacity: 0.9 }] : null;

  const bestSan = best?.san;
  const bestCp = lines[0]?.evalCp ?? 0;
  // Verdict from YOUR perspective (userColor), not the side to move — otherwise on the opponent's
  // turn it reads inverted (e.g. +6.9 for White showing "you're losing" while you play White).
  const winPct = Math.round(userColor === 'w' ? whiteShare(bestCp) : 100 - whiteShare(bestCp));
  const verdict = gameOver ? null
    : winPct >= 80 ? { key: 'verdict.winning', color: C.sage }
    : winPct >= 60 ? { key: 'verdict.better', color: C.sage }
    : winPct >= 40 ? { key: 'verdict.equal', color: sub(dark) }
    : winPct >= 20 ? { key: 'verdict.worse', color: C.amber }
    : { key: 'verdict.losing', color: C.neg };

  const overText = !gameOver ? '' : chess.isCheckmate()
    ? t(turn === 'w' ? 'play.blackWins' : 'play.whiteWins')
    : t('play.draw');

  // Move numbers continue from the scanned position's full-move count.
  const startNo = parseInt(initialFen.split(' ')[5] || '1', 10);
  const moveLabels = useMemo(() => {
    let mn = startNo; const out: string[] = [];
    plies.forEach((p, i) => {
      if (p.color === 'w') out.push(`${mn}.`);
      else { out.push(i === 0 ? `${mn}…` : ''); mn += 1; }
    });
    return out;
  }, [plies, startNo]);

  const boardEval = lines.length ? bestCp : 0;

  return (
    <Screen edges={{ top: true, bottom: false }}>
      <View className="flex-row items-center justify-between px-2 gap-1">
        <IconButton name="chevronLeft" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        <Text numberOfLines={1} className="flex-1 text-[15px] font-semibold text-center text-ink dark:text-ink-d">{t('play.title')}</Text>
        <SettingsButton />
      </View>

      <View className="flex-row items-center justify-center gap-2.5 px-3 pt-2">
        <EvalBar cp={boardEval} height={BOARD} dark={dark} flip={userColor === 'b'} />
        <View>
          <Board position={displayPos} size={BOARD}
            arrows={reviewing ? null : ((!gameOver && isUserTurn) ? arrows : null)}
            dark={dark}
            lastMove={reviewing ? reviewMove : lastMove}
            check={reviewing ? null : checkSquare}
            selected={reviewing ? null : selected}
            moveDots={reviewing ? [] : dests}
            flip={userColor === 'b'}
            onSquarePress={reviewing ? () => setReviewIdx(null) : onSquare} />
          {promo && (
            <View className="absolute inset-0 items-center justify-center" style={{ backgroundColor: 'rgba(8,9,11,0.55)' }}>
              <View className="flex-row gap-2 bg-card dark:bg-card-d rounded-2xl px-3 py-3 border border-line dark:border-line-d">
                {PROMO.map((x) => (
                  <Pressable key={x.p} onPress={() => commit(promo.from, promo.to, x.p)} className="w-12 h-12 rounded-xl items-center justify-center bg-sage active:opacity-80">
                    <Text className="text-white text-[20px] font-bold">{x.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </View>
      </View>

      {/* status line: reviewing a past move · game over · opponent's turn · your turn (suggest a move) */}
      {reviewing ? (
        <View className="items-center mt-2.5">
          <Text className="text-[13.5px] font-bold text-ink dark:text-ink-d">{t('play.reviewingMove', { san: plies[reviewIdx ?? 0]?.san ?? '' })}</Text>
          <Text className="text-[12px] text-sub dark:text-sub-d mt-0.5">{t('play.reviewTapBack')}</Text>
        </View>
      ) : gameOver ? (
        <Text className="text-center text-[15px] font-bold text-ink dark:text-ink-d mt-2.5">{overText}</Text>
      ) : !isUserTurn ? (
        <View className="items-center mt-2.5">
          <Text className="text-[13.5px] font-bold text-ink dark:text-ink-d">{t('play.opponentTurn')}</Text>
          {verdict && !analyzing && (
            <Text className="text-[12.5px] font-bold mt-0.5" style={{ color: verdict.color }}>{t(verdict.key)}</Text>
          )}
        </View>
      ) : bestSan ? (
        <View className="items-center mt-2.5">
          <View className="flex-row items-center justify-center gap-2">
            <Text className={'text-[12px] font-semibold text-sub dark:text-sub-d ' + upperCls(lang)} style={{ letterSpacing: 0.6 }}>{t('gameReview.bestMove')}</Text>
            <View className="rounded-lg bg-sage px-2.5 py-1"><Text className="text-white text-[15px] font-bold" style={{ fontVariant: ['tabular-nums'] }}>{bestSan}</Text></View>
            <Text className="text-[14px] font-bold" style={{ color: toUserCp(bestCp) >= 0 ? C.sage : C.neg, fontVariant: ['tabular-nums'] }}>{analyzing ? '…' : fmtCp(toUserCp(bestCp))}</Text>
          </View>
          {verdict && !analyzing && (
            <View className="flex-row items-center gap-1.5 mt-1">
              <Text className="text-[12px] text-sub dark:text-sub-d">{t('play.yourTurn')} ·</Text>
              <Text className="text-[12.5px] font-bold" style={{ color: verdict.color }}>{t(verdict.key)}</Text>
            </View>
          )}
        </View>
      ) : (
        <View className="flex-row items-center justify-center gap-2 mt-2.5">
          <ActivityIndicator size="small" color={C.sage} />
          <Text className="text-[12.5px] text-sub dark:text-sub-d">{t('gameReview.analyzing')}</Text>
        </View>
      )}

      {/* played-move strip */}
      <View className="px-4 pt-2.5">
        {plies.length > 0 && (
          <ScrollView ref={stripRef} horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1.5 py-0.5 px-1">
            {plies.map((p, i) => {
              const active = reviewIdx === i;
              return (
                <Pressable key={i} onPress={() => setReviewIdx(active ? null : i)}
                  className={'min-h-[32px] px-2.5 rounded-lg flex-row items-center gap-1 border active:opacity-80 ' +
                    (active ? 'bg-sage/15 border-sage' : 'bg-card dark:bg-card-d border-line dark:border-line-d')}>
                  {moveLabels[i] ? <Text className="text-[13px] text-ink/50 dark:text-ink-d/50" style={{ fontVariant: ['tabular-nums'] }}>{moveLabels[i]}</Text> : null}
                  <Text className="text-[13px] font-medium text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{p.san}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        {/* Persistent reminder that YOU drive the board by tapping — for both your move and the
            opponent's actual move (they won't follow the engine). Shown until the game ends. */}
        {!gameOver && !reviewing && (
          <Text className="text-center text-[12px] text-sub dark:text-sub-d py-1.5">{t('play.tapHint')}</Text>
        )}
        <View className="flex-row items-center gap-2 mt-2">
          <CtrlBtn icon="play" label={t('play.playBest')} onPress={playSuggested} disabled={gameOver || !best || !isUserTurn} tone="sage" />
          <CtrlBtn icon="skipBack" label={t('play.takeback')} onPress={takeback} disabled={!plies.length} />
          <CtrlBtn icon="rotate" label={t('play.reset')} onPress={reset} disabled={!plies.length} />
        </View>
      </View>

      {/* engine suggestions — TAP any row to play that move (not just the top one) */}
      <View className="flex-1 px-4 pt-3">
        {lines.length > 0 && !gameOver && isUserTurn && !reviewing && (
          <View className="flex-1 rounded-[12px] overflow-hidden border border-line dark:border-line-d">
            {lines.map((l, i) => (
              // Tap the ROW to preview this move (arrow on the board) without playing; tap the ▶ button
              // to actually play it. Lets you compare all three before committing.
              <Pressable
                key={i}
                onPress={() => setPreviewIdx(i)}
                className={'flex-1 flex-row items-center gap-2.5 px-3 py-2.5 active:opacity-80 ' +
                  (i === arrowIdx ? 'bg-sage/15 ' : 'bg-card dark:bg-card-d ') + (i ? 'border-t border-[#F0EBE0] dark:border-[#23262b]' : '')}>
                <Text className="w-[44px] text-[14px] font-bold" style={{ color: toUserCp(l.evalCp) >= 0 ? C.sage : C.neg, fontVariant: ['tabular-nums'] }}>{fmtCp(toUserCp(l.evalCp))}</Text>
                <Text className="text-[14px] font-bold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>{l.plies[0]?.san}</Text>
                {i === 0 && <View className="bg-sage/15 px-1.5 py-0.5 rounded"><Text className="text-[10px] font-bold uppercase text-sage">BEST</Text></View>}
                <Text numberOfLines={1} className="flex-1 text-[12px] text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>{l.plies.slice(1, 7).map((p) => p.san).join(' ')}</Text>
                <Pressable
                  onPress={() => { const m = l.plies[0]; if (m) commit(m.from, m.to, m.promotion); }}
                  hitSlop={10} className="w-9 h-9 rounded-full items-center justify-center bg-sage active:opacity-80">
                  <Icon name="play" size={15} color="#FFFFFF" />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* bottom actions */}
      <View className="px-4 flex-row gap-2 border-t border-line dark:border-line-d" style={{ paddingTop: 10, paddingBottom: insets.bottom + 10 }}>
        <Pressable onPress={() => setShowSave(true)} className="h-11 flex-1 rounded-2xl flex-row items-center justify-center gap-1 bg-card dark:bg-card-d border border-line dark:border-line-d">
          <Icon name="bookmark" size={16} color={ink(dark)} /><Text className="text-[12px] font-medium text-ink dark:text-ink-d">{t('gameReview.save')}</Text>
        </Pressable>
        <Pressable onPress={exportPgn} className="h-11 flex-1 rounded-2xl flex-row items-center justify-center gap-1 bg-card dark:bg-card-d border border-line dark:border-line-d">
          <Icon name="fileDown" size={16} color={ink(dark)} /><Text className="text-[12px] font-medium text-ink dark:text-ink-d">{t('gameReview.exportPgn')}</Text>
        </Pressable>
      </View>

      <SaveGameDialog
        visible={showSave} isPosition defaultTitle={title}
        onSave={onSaveConfirm} onCancel={() => setShowSave(false)}
      />
    </Screen>
  );
}
