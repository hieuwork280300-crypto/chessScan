// Confirm Sheet — review the recognized game (validated by chess.js). Moves are EDITABLE: tap the
// pencil on any cell to retype it; the whole sheet re-validates on every edit (so fixing an early
// misread cascades and un-flags the rest). Uncertain OCR = amber, illegal = red with suggestions,
// 'pending' (after the first illegal) = greyed. Paged (not one long scroll), per the design.

import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { ZoomableImage } from '@/components/ZoomableImage';
import { TextLink } from '@/components/ui/TextLink';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Board } from '@/components/Board';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { upperCls } from '@/lib/i18n';
import { computeLinePositions, fenToPos } from '@/lib/board';
import { fenBeforeCell, legalDestsFrom, sanForMove, validateSheet } from '@/lib/validation';
import { STD_FEN } from '@/constants/chess';
import { GAME_PLIES } from '@/lib/mockData';
import { getScan, patchScan } from '@/lib/scanStore';
import { C, sub as subColor } from '@/constants/colors';
import type { SheetMove } from '@/lib/recognition';
import type { MoveCell } from '@/lib/validation';
import type { Ply, Square } from '@/types/chess';

const ROW_H = 50; // approx height of one move row (dp) — used to fit a page to the screen

type PickerState =
  | { phase: 'idle' }
  | { phase: 'piece-selected'; from: Square; dests: Square[] }
  | { phase: 'promoting'; from: Square; to: Square };

interface ICell extends MoveCell { idx: number }
interface Row { n: number; w?: ICell; b?: ICell }

// Demo fallback (deep-linked without a scan): pair the mock plies into move rows.
function pliesToMoves(plies: Ply[]): SheetMove[] {
  const out: SheetMove[] = [];
  for (let i = 0; i < plies.length; i += 2) {
    out.push({ moveNumber: i / 2 + 1, white: plies[i]?.san, black: plies[i + 1]?.san });
  }
  return out;
}

export default function ConfirmSheet() {
  const { dark, t, lang } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const init = useMemo(() => {
    const s = getScan();
    // A real sheet scan — even one that read ZERO moves (blank/illegible/wrong photo) — must NOT be
    // replaced by the built-in demo game; that would present a game the user never played. Only a
    // deep-link to /confirm-sheet with NO scan at all falls back to the demo.
    if (s?.mode === 'sheet') return { moves: s.sheetMoves ?? [], uncertain: s.uncertainMoves ?? [] };
    return { moves: pliesToMoves(GAME_PLIES), uncertain: [2, 4] };
  }, []);
  // Original capture (kept in the scan store) — shown next to the read moves so the user can
  // eyeball the source. Absent for manual/demo entry, where we fall back to the board-only layout.
  const imageUri = useMemo(() => getScan()?.imageUri ?? null, []);
  const isDemo = useMemo(() => getScan()?.mock === true, []);

  // Editable source of truth → everything below re-derives from it on each edit.
  const [moves, setMoves] = useState<SheetMove[]>(init.moves);
  // OCR-uncertain move numbers (amber). Stateful so editing a row clears its flag — the user has
  // now reviewed it; otherwise a re-validated move would stay amber and an edit would look ignored.
  const [uncertain, setUncertain] = useState<number[]>(init.uncertain);
  const { plies, cells } = useMemo(() => validateSheet(moves, uncertain), [moves, uncertain]);
  const positions = useMemo(() => computeLinePositions(fenToPos(STD_FEN), plies), [plies]);

  const rows = useMemo<Row[]>(() => {
    const map = new Map<number, Row>();
    cells.forEach((c, idx) => {
      const row = map.get(c.moveNumber) ?? { n: c.moveNumber };
      row[c.side] = { ...c, idx };
      map.set(c.moveNumber, row);
    });
    return [...map.values()];
  }, [cells]);

  // Rows per page are derived from the measured grid height so a page always fits without scrolling.
  const [gridH, setGridH] = useState(0);
  const perPage = gridH > 0 ? Math.max(4, Math.floor(gridH / ROW_H)) : 8;
  const totalPages = Math.max(1, Math.ceil(rows.length / perPage));
  const [page, setPage] = useState(0);
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = rows.slice(safePage * perPage, (safePage + 1) * perPage);

  const [cursor, setCursor] = useState(() => Math.max(0, plies.length - 1));
  const [editing, setEditing] = useState<ICell | null>(null);
  const [draft, setDraft] = useState('');
  // Picker state for the in-modal tap-to-pick board. 'idle' = waiting for the first tap (source).
  // 'piece-selected' = first tap landed on an own-color piece; `dests` lights up legal targets.
  // 'promoting' = the second tap committed a pawn move to rank 1/8; the overlay asks which piece.
  const [picker, setPicker] = useState<PickerState>({ phase: 'idle' });

  // FEN to play from in the picker (the position right before the editing cell's move).
  // null for 'pending' cells (those after the first illegal move) — board hidden in that case.
  const pickerFen = useMemo(() => (editing ? fenBeforeCell(plies, editing.idx) : null), [editing, plies]);

  // Reset the picker whenever the modal opens a new cell or closes.
  useEffect(() => { setPicker({ phase: 'idle' }); }, [editing?.moveNumber, editing?.side]);

  const [inspecting, setInspecting] = useState(false);

  const needsAttention = cells.filter((c) => c.flag === 'uncertain' || c.flag === 'invalid');
  const hasIllegal = cells.some((c) => c.flag === 'invalid');
  const cursorPly = plies[Math.min(cursor, plies.length - 1)];

  // Two square tiles (board + original) side by side when we have the photo.
  const tileSize = Math.min(176, Math.floor((width - 48 - 12) / 2));
  const boardPos = positions[Math.min(cursor + 1, positions.length - 1)];
  const boardArrows = cursorPly ? [{ from: cursorPly.from, to: cursorPly.to, width: 6 }] : null;
  const statusBlock = (
    <>
      <Text className="text-[16px] font-semibold text-ink dark:text-ink-d">{cursorPly?.name ?? cursorPly?.san ?? '—'}</Text>
      {needsAttention.length > 0 ? (
        <View className="mt-1.5 flex-row items-start gap-1.5">
          <View className="w-2 h-2 rounded-full bg-amber mt-1.5" />
          <Text className="text-[13px] text-amber font-medium flex-1">{t('csheet.needAttention', { n: needsAttention.length })}</Text>
        </View>
      ) : (
        <View className="mt-1.5 flex-row items-center gap-1.5">
          <Icon name="check" size={15} strokeWidth={2} color={C.sage} />
          <Text className="text-[13px] text-sub dark:text-sub-d flex-1">{t('csheet.allClear')}</Text>
        </View>
      )}
    </>
  );

  function openEdit(cell: ICell) {
    setEditing(cell);
    setDraft(cell.san === '?' ? '' : cell.san);
    if (cell.idx < plies.length) setCursor(cell.idx);
  }
  function saveEdit() {
    if (!editing) return;
    const v = draft.trim();
    const key = editing.side === 'w' ? 'white' : 'black';
    const num = editing.moveNumber;
    setMoves((prev) => prev.map((m) => (m.moveNumber === num ? { ...m, [key]: v } : m)));
    setUncertain((prev) => prev.filter((n) => n !== num)); // edited = reviewed → drop the amber flag
    setEditing(null);
  }

  // Commit a picked from/to (optionally with a promotion piece). Writes the canonical chess.js
  // SAN through the same setMoves path as manual typing, so cascade re-validation keeps working.
  function commitPickedMove(from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') {
    if (!editing || !pickerFen) return;
    const san = sanForMove(pickerFen, from, to, promotion);
    if (!san) {
      if (__DEV__) {
        // Defensive: the dest was validated via legalDestsFrom; reaching here means picker
        // state and pickerFen desynced (likely stale `plies` between taps). Surface in dev.
        console.warn('[picker] commitPickedMove: illegal SAN', { from, to, promotion, fen: pickerFen });
      }
      return;
    }
    const key = editing.side === 'w' ? 'white' : 'black';
    const num = editing.moveNumber;
    setMoves((prev) => prev.map((m) => (m.moveNumber === num ? { ...m, [key]: san } : m)));
    setUncertain((prev) => prev.filter((n) => n !== num));
    setEditing(null);
    setPicker({ phase: 'idle' });
  }

  // One handler routes every square tap through the picker state machine.
  function onPickerSquare(sq: Square) {
    if (!pickerFen) return;
    // Promotion overlay is open → ignore taps on the board behind it.
    if (picker.phase === 'promoting') return;

    if (picker.phase === 'piece-selected') {
      // Tap same source again → deselect.
      if (sq === picker.from) { setPicker({ phase: 'idle' }); return; }
      // Tap a legal destination → check for promotion.
      if (picker.dests.includes(sq)) {
        // Pawn arriving on rank 1 or rank 8 needs a promotion piece. Detect by reading the piece
        // type from chess.js (more robust than re-parsing FEN here).
        const isPromo =
          (sq[1] === '8' || sq[1] === '1') &&
          sanForMove(pickerFen, picker.from, sq, 'q') !== null && // legal as promotion
          sanForMove(pickerFen, picker.from, sq) === null;         // illegal without piece
        if (isPromo) { setPicker({ phase: 'promoting', from: picker.from, to: sq }); return; }
        commitPickedMove(picker.from, sq);
        return;
      }
      // Tap a non-destination square: if it holds an own-color piece, switch source.
      const dests = legalDestsFrom(pickerFen, sq);
      if (dests.length > 0) { setPicker({ phase: 'piece-selected', from: sq, dests }); return; }
      // Otherwise ignore.
      return;
    }

    // idle → first tap. Must land on an own-color piece with at least one legal move.
    const dests = legalDestsFrom(pickerFen, sq);
    if (dests.length > 0) setPicker({ phase: 'piece-selected', from: sq, dests });
  }

  // Persist the edited/re-validated plies, then review. `plies` already stops at the first illegal
  // move, so this doubles as the escape hatch: when a move can't be deciphered, the user can still
  // review everything up to it instead of being blocked on the whole game.
  function startReview() {
    patchScan({ plies, cells });
    // Collapse the capture funnel (camera → crop → confirm) so the review result sits directly on Home
    // — review's Home button then returns straight Home, same as the position flow. Moves are already
    // edited/validated on THIS screen, so the user never needs to come back here from review.
    if (router.canDismiss()) router.dismissAll();
    router.push({ pathname: '/review', params: { mode: 'sheet' } });
  }
  // Multi-page: persist the current (possibly edited) moves, then scan another page that gets
  // chained on — for games that run across two sheets / front+back.
  function addPage() {
    patchScan({ sheetMoves: moves, uncertainMoves: uncertain });
    // Collapse the current capture funnel (camera → crop → confirm) before launching the next page's
    // scan — the merge reads the in-memory scan store, not the nav stack, so stacking another whole
    // pipeline per page would just pin images/engine state and creep toward an OOM.
    if (router.canDismiss()) router.dismissAll();
    router.push({ pathname: '/camera', params: { mode: 'sheet', append: '1' } });
  }

  function Cell({ cell }: { cell?: ICell }) {
    if (!cell) return <View className="flex-1 min-h-[40px]" />;
    const bad = cell.flag === 'uncertain' || cell.flag === 'invalid';
    const illegal = cell.flag === 'invalid';
    const pending = cell.flag === 'pending';
    const legal = cell.idx < plies.length;
    const active = legal && cursor === cell.idx;
    return (
      <View className={'flex-1 flex-row items-center min-h-[40px] rounded-lg ' + (active ? 'bg-sage/15' : bad ? 'bg-amber/10' : '')}>
        <Pressable
          onPress={() => (legal ? setCursor(cell.idx) : openEdit(cell))}
          className="flex-1 flex-row items-center pl-3 min-h-[40px]">
          <Text
            className={'text-[16px] font-medium ' + (active ? 'text-sage' : pending ? 'text-sub dark:text-sub-d' : 'text-ink dark:text-ink-d') + (illegal ? ' underline' : '')}
            style={{ fontVariant: ['tabular-nums'] }}>
            {cell.san}
          </Text>
          {bad && <View className="ml-1.5 w-2 h-2 rounded-full bg-amber" />}
        </Pressable>
        <Pressable onPress={() => openEdit(cell)} hitSlop={8} className="px-2.5 h-10 items-center justify-center">
          <Icon name="pencil" size={13} color={subColor(dark)} />
        </Pressable>
      </View>
    );
  }

  return (
    <Screen edges={{ top: true, bottom: false }}>
      <View className="flex-row items-center justify-between px-2">
        <TextLink onPress={() => router.back()} className="px-1">{t('csheet.retake')}</TextLink>
        <Text className="text-[16px] font-semibold text-ink dark:text-ink-d">{t('csheet.title')}</Text>
        <SettingsButton />
      </View>

      {isDemo && (
        <View className="flex-row items-center gap-1.5 mx-6 mt-1 px-3 py-2 rounded-lg" style={{ backgroundColor: dark ? '#39331f' : '#FAF3E0' }}>
          <Icon name="alertCircle" size={14} color={C.amber} />
          <Text className="flex-1 text-[12px] text-ink dark:text-ink-d">{t('scan.demoData')}</Text>
        </View>
      )}

      {/* source preview: the live board, plus the original capture when we have it */}
      <View className="px-6 pt-1 pb-3">
        {imageUri ? (
          <>
            <View className="flex-row gap-3">
              <View>
                <View className="rounded-[10px] overflow-hidden border border-line dark:border-line-d">
                  <Board position={boardPos} size={tileSize} dark={dark} arrows={boardArrows} />
                </View>
                <Text className={'mt-1.5 text-[11px] font-semibold tracking-wide text-sub dark:text-sub-d ' + upperCls(lang)}>{t('csheet.board')}</Text>
              </View>
              <Pressable onPress={() => setInspecting(true)} className="active:opacity-90">
                <View className="rounded-[10px] overflow-hidden border border-line dark:border-line-d" style={{ width: tileSize, height: tileSize }}>
                  <Image source={{ uri: imageUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" transition={120} />
                  <View className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
                    <Icon name="maximize" size={15} strokeWidth={2} color={C.white} />
                  </View>
                </View>
                <Text className={'mt-1.5 text-[11px] font-semibold tracking-wide text-sub dark:text-sub-d ' + upperCls(lang)}>{t('csheet.original')}</Text>
              </Pressable>
            </View>
            <View className="mt-2.5">{statusBlock}</View>
          </>
        ) : (
          <View className="flex-row items-center gap-4">
            <View className="rounded-[8px] overflow-hidden border border-line dark:border-line-d">
              <Board position={boardPos} size={156} dark={dark} arrows={boardArrows} />
            </View>
            <View className="flex-1">{statusBlock}</View>
          </View>
        )}
      </View>

      {/* move grid (paged) */}
      <View className="flex-1 px-6">
        <View className="flex-row items-center justify-between px-1 pb-1.5">
          <Text className={'text-[12px] font-semibold tracking-wide text-sub dark:text-sub-d ' + upperCls(lang)}>{t('csheet.recognized')}</Text>
          <View className="flex-row items-center gap-1">
            <Pressable onPress={() => setPage((p) => Math.max(0, p - 1))} disabled={safePage === 0} hitSlop={6} className="w-6 h-6 items-center justify-center">
              <Icon name="chevronLeft" size={15} color={subColor(dark)} />
            </Pressable>
            <Text className="text-[12px] text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>
              {t('csheet.page', { n: safePage + 1, total: totalPages })}
            </Text>
            <Pressable onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={safePage >= totalPages - 1} hitSlop={6} className="w-6 h-6 items-center justify-center">
              <Icon name="chevronRight" size={15} color={subColor(dark)} />
            </Pressable>
          </View>
        </View>
        <View className="flex-row px-1 pb-1">
          <Text className="w-[28px] text-[12px] font-semibold uppercase text-sub dark:text-sub-d">#</Text>
          <Text className={'flex-1 px-3 text-[12px] font-semibold text-sub dark:text-sub-d ' + upperCls(lang)}>{t('save.white')}</Text>
          <Text className={'flex-1 px-3 text-[12px] font-semibold text-sub dark:text-sub-d ' + upperCls(lang)}>{t('save.black')}</Text>
        </View>
        <View className="flex-1" onLayout={(e) => setGridH(e.nativeEvent.layout.height)}>
          <View className="rounded-[12px] border border-line dark:border-line-d bg-card dark:bg-card-d overflow-hidden">
            {pageRows.map((r, i) => (
              <View key={r.n} className={'flex-row items-center px-2 py-1 ' + (i ? 'border-t border-[#F0EBE0] dark:border-[#23262b]' : '')}>
                <Text className="w-[28px] text-center text-[14px] text-sub dark:text-sub-d" style={{ fontVariant: ['tabular-nums'] }}>{r.n}</Text>
                <Cell cell={r.w} />
                <Cell cell={r.b} />
              </View>
            ))}
          </View>
        </View>
      </View>

      <View className="px-6 border-t border-line dark:border-line-d" style={{ paddingTop: 12, paddingBottom: insets.bottom + 10 }}>
        <Pressable onPress={addPage} className="flex-row items-center justify-center gap-1.5 h-11 mb-2 rounded-2xl border border-line dark:border-line-d active:opacity-80">
          <Icon name="sheet" size={16} color={C.sage} />
          <Text className="text-sage text-[14px] font-semibold">{t('csheet.addPage')}</Text>
        </Pressable>
        <PrimaryButton onPress={startReview} icon="play" disabled={hasIllegal || plies.length === 0}>
          {t('csheet.start')}
        </PrimaryButton>
        {plies.length === 0 ? (
          <Text className="text-center text-[12.5px] text-sub dark:text-sub-d mt-2">{t('csheet.noMoves')}</Text>
        ) : hasIllegal ? (
          <>
            <Text className="text-center text-[12.5px] text-sub dark:text-sub-d mt-2">{t('csheet.fixFirst')}</Text>
            {plies.length > 0 && (
              <Pressable onPress={startReview} hitSlop={6} className="mt-2 h-9 items-center justify-center">
                <Text className="text-sage text-[13.5px] font-semibold">{t('csheet.reviewValid', { n: plies.length })}</Text>
              </Pressable>
            )}
          </>
        ) : null}
      </View>

      {/* edit move */}
      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <Pressable className="flex-1 items-center justify-center px-8" style={{ backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setEditing(null)}>
          <Pressable onPress={() => {}} className="w-full max-h-[88%] rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d p-4">
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text className="text-[14px] font-semibold text-ink dark:text-ink-d mb-2">
                {t('csheet.editMove', { n: editing?.moveNumber ?? 0, side: editing?.side === 'w' ? t('save.white') : t('save.black') })}
              </Text>
              {editing && editing.flag === 'pending' && (
                <View className="flex-row items-start gap-1.5 mb-3 px-2 py-2 rounded-lg" style={{ backgroundColor: dark ? '#39331f' : '#FAF3E0' }}>
                  <View className="w-2 h-2 rounded-full bg-amber mt-1.5" />
                  <Text className="flex-1 text-[12.5px] text-ink dark:text-ink-d">{t('csheet.pendingHint')}</Text>
                </View>
              )}
              <TextInput
                value={draft} onChangeText={setDraft} autoFocus={!pickerFen} autoCapitalize="none" autoCorrect={false}
                placeholder={t('csheet.editHint')} placeholderTextColor={subColor(dark)}
                onSubmitEditing={saveEdit}
                className="h-11 px-3 rounded-lg border border-line dark:border-line-d text-[16px] text-ink dark:text-ink-d"
                style={{ fontVariant: ['tabular-nums'] }}
              />

              {pickerFen && (
                <View className="mt-3 items-center">
                  <Text className="text-[12px] text-sub dark:text-sub-d mb-2">{t('csheet.orTapAPiece')}</Text>
                  <View style={{ position: 'relative' }}>
                    <Board
                      position={fenToPos(pickerFen)}
                      size={Math.min(256, width - 96, height * 0.38)}
                      dark={dark}
                      onSquarePress={onPickerSquare}
                      selected={picker.phase !== 'idle' ? picker.from : null}
                      highlight={picker.phase === 'piece-selected' ? picker.dests : picker.phase === 'promoting' ? [picker.to] : null}
                    />
                    {picker.phase === 'promoting' && (
                      <Pressable
                        onPress={() => setPicker({ phase: 'piece-selected', from: picker.from, dests: legalDestsFrom(pickerFen, picker.from) })}
                        style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
                        <Pressable onPress={() => { /* swallow taps on the picker card */ }} className="bg-card dark:bg-card-d rounded-xl p-3 border border-line dark:border-line-d">
                          <Text className="text-center text-[12px] text-sub dark:text-sub-d mb-2">{t('csheet.promoteTo')}</Text>
                          <View className="flex-row gap-2">
                            {(['q', 'r', 'b', 'n'] as const).map((p) => (
                              <Pressable
                                key={p}
                                onPress={() => commitPickedMove(picker.from, picker.to, p)}
                                className="w-12 h-12 rounded-lg bg-sage/15 border border-sage items-center justify-center">
                                <Text className="text-sage text-[20px] font-semibold">{p.toUpperCase()}</Text>
                              </Pressable>
                            ))}
                          </View>
                        </Pressable>
                      </Pressable>
                    )}
                  </View>
                  <Text className="text-[12px] text-sub dark:text-sub-d mt-2">{t('csheet.tapPiece')}</Text>
                </View>
              )}

              {!!editing?.suggest?.length && (
                <View className="flex-row flex-wrap gap-2 mt-3">
                  <Text className="w-full text-[12px] text-sub dark:text-sub-d">{t('csheet.didYouMean')}</Text>
                  {editing.suggest.map((s) => (
                    <Pressable key={s} onPress={() => setDraft(s)} className="h-9 px-3 rounded-lg bg-sage/15 border border-sage items-center justify-center">
                      <Text className="text-sage text-[13px] font-semibold">{s}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <View className="flex-row gap-2 mt-4">
                <Pressable onPress={saveEdit} className="flex-1 h-11 rounded-lg bg-sage items-center justify-center">
                  <Text className="text-white text-[14px] font-semibold">{t('common.save')}</Text>
                </Pressable>
                <Pressable onPress={() => setEditing(null)} className="flex-1 h-11 rounded-lg border border-line dark:border-line-d items-center justify-center">
                  <Text className="text-ink dark:text-ink-d text-[14px] font-medium">{t('common.cancel')}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* inspect the original capture (pinch / pan / double-tap to zoom) */}
      <Modal visible={inspecting} transparent animationType="fade" onRequestClose={() => setInspecting(false)}>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' }}>
          <View className="flex-row items-center justify-between px-4" style={{ paddingTop: insets.top + 6 }}>
            <Text className="text-white text-[15px] font-semibold">{t('csheet.original')}</Text>
            <Pressable onPress={() => setInspecting(false)} hitSlop={10} className="w-10 h-10 items-center justify-center">
              <Icon name="x" size={22} color={C.white} />
            </Pressable>
          </View>
          {imageUri && <ZoomableImage uri={imageUri} />}
          <Text className="text-center text-[12px]" style={{ color: 'rgba(255,255,255,0.6)', paddingTop: 8, paddingBottom: insets.bottom + 12 }}>
            {t('csheet.zoomHint')}
          </Text>
        </GestureHandlerRootView>
      </Modal>
    </Screen>
  );
}
