// Confirm Position — review/fix the recognized board, set side to move, then analyze.
// Tap-based editing: pick a palette piece (or eraser) to "paint" squares, or tap a piece
// then a destination to move it. (Drag is a later enhancement.)

import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { TextLink } from '@/components/ui/TextLink';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { Segmented } from '@/components/ui/Segmented';
import { Board } from '@/components/Board';
import { Icon, type IconName } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { SvgXml } from 'react-native-svg';
import { fenToPos, posToFen } from '@/lib/board';
import { FILES, SCAN_FEN, STD_FEN } from '@/constants/chess';
import { PIECE_SVG } from '@/constants/pieces';
import { C } from '@/constants/colors';
import { getScan, patchScan } from '@/lib/scanStore';
import { positionIssues, type PositionIssue } from '@/lib/validation';
import type { PieceCode, Position, Square } from '@/types/chess';

function initialFen(): string {
  const s = getScan();
  return s?.mode === 'position' && s.fen ? s.fen : `${SCAN_FEN} w - - 0 1`;
}

const PALETTE = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'] as const;
type Brush = (typeof PALETTE)[number] | 'erase';

function Glyph({ piece, size }: { piece: PieceCode; size: number }) {
  const svg = PIECE_SVG[piece];
  if (!svg) return null; // malformed code → render nothing instead of crashing react-native-svg
  return <SvgXml xml={svg} width={size} height={size} />;
}

// One piece in the palette (6 per row: a white row + a black row).
function PieceCell({ pc, active, onPress }: { pc: PieceCode; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress}
      className={'w-[15%] aspect-square rounded-xl items-center justify-center border ' +
        (active ? 'bg-sage/15 border-sage' : 'bg-card dark:bg-card-d border-line dark:border-line-d')}>
      <Glyph piece={pc} size={32} />
    </Pressable>
  );
}

// One pill in the orientation/reset control rows.
function CtrlBtn({ icon, iconSize = 14, label, onPress }: { icon: IconName; iconSize?: number; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-1.5 h-9 px-3.5 rounded-full border border-line dark:border-line-d bg-card dark:bg-card-d active:opacity-80">
      <Icon name={icon} size={iconSize} color={C.sub} />
      <Text className="text-[13px] font-medium text-ink dark:text-ink-d">{label}</Text>
    </Pressable>
  );
}

// 180° board rotation — fixes a scan read from the opponent's side (every piece lands on the
// diagonally-opposite square; colors are unchanged). a1↔h8, e1↔d8, …
const rotateSquare = (sq: Square): Square =>
  (FILES[7 - FILES.indexOf(sq[0] as (typeof FILES)[number])] + (9 - parseInt(sq[1], 10))) as Square;
function rotate180(p: Position): Position {
  const out: Position = {};
  for (const [sq, piece] of Object.entries(p)) out[rotateSquare(sq as Square)] = piece;
  return out;
}

// 90° clockwise board rotation — fixes a board photographed from the SIDE, which de-warps to a
// sideways grid that neither Flip (180°) nor manual editing can sort out quickly. (col,row) →
// (row, 7−col): a1→a8, h1→a1. Tap repeatedly to cycle through all four orientations.
const rotate90Square = (sq: Square): Square =>
  (FILES[parseInt(sq[1], 10) - 1] + (8 - FILES.indexOf(sq[0] as (typeof FILES)[number]))) as Square;
function rotate90(p: Position): Position {
  const out: Position = {};
  for (const [sq, piece] of Object.entries(p)) out[rotate90Square(sq as Square)] = piece;
  return out;
}

// Horizontal mirror across the file axis — fixes a read whose left/right (a↔h) came out reversed,
// which Flip (180°) and Rotate (90°) can't undo without also moving White to the far side. Rank is
// unchanged; file f → 7−f (a↔h, b↔g, …). Colors unchanged.
const mirrorSquare = (sq: Square): Square =>
  (FILES[7 - FILES.indexOf(sq[0] as (typeof FILES)[number])] + sq[1]) as Square;
function mirror(p: Position): Position {
  const out: Position = {};
  for (const [sq, piece] of Object.entries(p)) out[mirrorSquare(sq as Square)] = piece;
  return out;
}

export default function ConfirmPosition() {
  const { dark, t } = useApp();
  const insets = useSafeAreaInsets();
  // Resolve the scanned board once, auto-rotating it (and its suspect squares) if it came in
  // upside-down — so the user lands on a right-side-up board instead of analyzing nonsense.
  const init = useMemo(() => {
    const raw = fenToPos(initialFen());
    // Auto-rotate ONLY on the model's read of which colour faced the camera — NEVER inferred from
    // piece positions. (The old king-rank heuristic wrongly flipped CORRECT boards where White's
    // king had legitimately advanced to rank 7-8 in an attack/endgame.) 'black-bottom' = Black faced
    // the camera ⇒ the board came in upside-down ⇒ rotate 180°. 'white-bottom'/'uncertain'/absent ⇒
    // don't rotate (the orientation hint banner below nudges the user to Flip if it still looks off).
    const flipped = getScan()?.orientation === 'black-bottom';
    const sus = getScan()?.uncertainSquares ?? [];
    return {
      pos: flipped ? rotate180(raw) : raw,
      suspect: flipped ? sus.map(rotateSquare) : sus,
      flipped,
    };
  }, []);
  const [pos, setPos] = useState<Position>(init.pos);
  const [turn, setTurn] = useState<'w' | 'b'>(() => (initialFen().split(' ')[1] === 'b' ? 'b' : 'w'));
  const [sel, setSel] = useState<Square | null>(null);
  const [brush, setBrush] = useState<Brush | null>(null);
  // Squares the recognition ensemble flagged — shown amber until the user touches them.
  const [suspect, setSuspect] = useState<Square[]>(init.suspect);
  const [autoFlipped] = useState(init.flipped);
  const isDemo = getScan()?.mock === true;
  // Model's read of which side faced the camera — when it isn't confidently white-bottom, nudge the
  // user toward Flip (a board read from Black's side comes out rotated and analyzes to nonsense).
  const orientation = getScan()?.orientation;
  const maybeFlipped = !!orientation && orientation !== 'white-bottom';

  const clearSuspect = (...sqs: Square[]) =>
    setSuspect((s) => (s.length ? s.filter((q) => !sqs.includes(q)) : s));

  function onSquare(sq: Square) {
    if (brush) {
      setPos((p) => {
        const np = { ...p };
        if (brush === 'erase') delete np[sq];
        else np[sq] = brush;
        return np;
      });
      clearSuspect(sq);
      return;
    }
    // move mode
    if (sel) {
      if (sel === sq) { setSel(null); return; }
      setPos((p) => {
        const np = { ...p };
        np[sq] = np[sel];
        delete np[sel];
        return np;
      });
      clearSuspect(sel, sq);
      setSel(null);
    } else if (pos[sq]) {
      setSel(sq);
    }
  }

  // Whole board read from the wrong side → rotate the placement 180° (and the suspect squares with
  // it) instead of dragging every piece by hand. Side to move is set separately below.
  function flip() {
    setPos((p) => rotate180(p));
    setSuspect((s) => s.map(rotateSquare));
    setSel(null);
  }
  // Board photographed from the side comes out sideways (90°); Flip can't fix that. Rotate 90° per
  // tap until it's upright.
  function turn90() {
    setPos((p) => rotate90(p));
    setSuspect((s) => s.map(rotate90Square));
    setSel(null);
  }
  // Left/right got swapped (a↔h) but White is already on the near side — mirror across the files
  // instead of flipping, so White stays at the bottom.
  function mirrorLR() {
    setPos((p) => mirror(p));
    setSuspect((s) => s.map(mirrorSquare));
    setSel(null);
  }
  function resetStart() {
    setPos(fenToPos(STD_FEN));
    setSuspect([]); setSel(null); setBrush(null);
  }
  function clearBoard() {
    setPos({});
    setSuspect([]); setSel(null); setBrush(null);
  }

  const issues = positionIssues(pos, turn);

  // Render an issue code (+ params) in the active language; translate the side param too.
  function describe(issue: PositionIssue): string {
    const params: Record<string, string | number> = { ...(issue.params ?? {}) };
    if (params.side === 'w') params.side = t('side.white');
    else if (params.side === 'b') params.side = t('side.black');
    return t(issue.code, params);
  }

  function analyze() {
    if (issues.errors.length) {
      Alert.alert(t('cpos.fixFirst'), issues.errors.slice(0, 4).map(describe).join('\n'));
      return;
    }
    const fen = posToFen(pos, turn);
    patchScan({ mode: 'position', fen });
    // Collapse the capture funnel (camera → crop → confirm) so the review result sits directly on
    // Home — Back from review then returns Home, not back through the capture steps. Re-editing the
    // position uses the explicit Edit button in review, so this loses nothing. Matches the saved-game
    // flow, which already opens review straight on Home.
    if (router.canDismiss()) router.dismissAll();
    router.push({ pathname: '/review', params: { mode: 'position', fen } });
  }

  return (
    <Screen edges={{ top: true, bottom: false }}>
      <View className="flex-row items-center justify-between px-2">
        <TextLink onPress={() => router.back()} className="px-1">{t('cpos.retake')}</TextLink>
        <Text className="text-[16px] font-semibold text-ink dark:text-ink-d">{t('cpos.title')}</Text>
        <SettingsButton />
      </View>

      <ScrollView className="flex-1 px-6 pt-1" showsVerticalScrollIndicator={false}>
        {isDemo && (
          <View className="flex-row items-center gap-1.5 mb-3 px-3 py-2 rounded-lg" style={{ backgroundColor: dark ? '#39331f' : '#FAF3E0' }}>
            <Icon name="alertCircle" size={14} color={C.amber} />
            <Text className="flex-1 text-[12px] text-ink dark:text-ink-d">{t('scan.demoData')}</Text>
          </View>
        )}
        <View className="flex-row items-center gap-3 mb-4">
          <View className="rounded-[8px] overflow-hidden border border-line dark:border-line-d">
            <Board position={pos} size={56} />
          </View>
          <View className="flex-1">
            <Text className="text-[13px] font-semibold text-ink dark:text-ink-d">{t('cpos.fromPhoto')}</Text>
            <Text className="text-[13px] text-sub dark:text-sub-d">{t('cpos.hint')}</Text>
          </View>
        </View>

        <View className="items-center">
          <Board position={pos} size={300} selected={sel} highlight={suspect} dark={dark} onSquarePress={onSquare} />
        </View>

        <View className="items-center mt-3">
          {/* one clean row — just the orientation fixes (the scan can come in rotated/mirrored).
              Editing tools (erase/clear/start pos) live with the piece tray below. */}
          <View className="flex-row items-center justify-center" style={{ gap: 8 }}>
            <CtrlBtn icon="rotate" label={t('cpos.flip')} onPress={flip} />
            <CtrlBtn icon="mirror" label={t('cpos.mirror')} onPress={mirrorLR} />
            <CtrlBtn icon="rotate" label={t('cpos.rotate90')} onPress={turn90} />
          </View>
          {autoFlipped ? (
            <Text className="text-[12px] text-amber mt-1.5 text-center px-4">{t('cpos.autoFlipped')}</Text>
          ) : maybeFlipped ? (
            <Text className="text-[12px] text-amber mt-1.5 text-center px-4">{t('cpos.flipHint')}</Text>
          ) : null}
        </View>

        {suspect.length > 0 && (
          <View className="flex-row items-center justify-center gap-1.5 mt-2.5">
            <View style={{ width: 11, height: 11, borderRadius: 3, backgroundColor: C.amber, opacity: 0.4 }} />
            <Text className="text-[12.5px] text-sub dark:text-sub-d">{t('cpos.suspectHint', { n: suspect.length })}</Text>
          </View>
        )}

        {(issues.errors.length > 0 || issues.warnings.length > 0) && (
          <View
            style={{
              marginTop: 16, borderRadius: 12, padding: 12, borderWidth: 1,
              borderColor: issues.errors.length ? '#C2533F' : C.amber,
              backgroundColor: issues.errors.length ? (dark ? '#3a201c' : '#FBEAE6') : (dark ? '#39331f' : '#FAF3E0'),
            }}>
            <View className="flex-row items-center gap-1.5 mb-1">
              <Icon name="alertCircle" size={15} color={issues.errors.length ? '#C2533F' : C.amber} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: issues.errors.length ? '#C2533F' : C.amber }}>
                {issues.errors.length ? t('cpos.errBanner') : t('cpos.warnBanner')}
              </Text>
            </View>
            {[...issues.errors, ...issues.warnings].slice(0, 3).map((m, i) => (
              <Text key={i} className="text-ink dark:text-ink-d" style={{ fontSize: 12.5, lineHeight: 18 }}>• {describe(m)}</Text>
            ))}
          </View>
        )}

        <View className="mt-5">
          <Segmented
            value={turn} onChange={setTurn}
            options={[{ value: 'w', label: t('cpos.whiteToMove'), dot: 'w' }, { value: 'b', label: t('cpos.blackToMove'), dot: 'b' }]}
          />
        </View>
        <View className="h-3" />
      </ScrollView>

      {/* palette tray + analyze */}
      <View className="px-6 border-t border-line dark:border-line-d bg-bg dark:bg-bg-d" style={{ paddingTop: 10, paddingBottom: insets.bottom + 10 }}>
        <Text className="text-center text-[13px] font-medium text-sub dark:text-sub-d mb-2">
          {brush ? (brush === 'erase' ? t('cpos.eraserHint') : t('cpos.placeHint')) : t('cpos.pickHint')}
        </Text>
        {/* white row, then black row — each a clean 6 (no mixed/overflow), eraser is its own tool */}
        <View className="flex-row justify-between mb-1.5">
          {PALETTE.slice(0, 6).map((pc) => (
            <PieceCell key={pc} pc={pc} active={brush === pc} onPress={() => setBrush((b) => (b === pc ? null : pc))} />
          ))}
        </View>
        <View className="flex-row justify-between mb-2">
          {PALETTE.slice(6, 12).map((pc) => (
            <PieceCell key={pc} pc={pc} active={brush === pc} onPress={() => setBrush((b) => (b === pc ? null : pc))} />
          ))}
        </View>
        {/* editing tools, grouped as one tidy line: erase (toggle), clear all, reset to start */}
        <View className="flex-row items-center justify-center mb-3" style={{ gap: 20 }}>
          <Pressable onPress={() => setBrush((b) => (b === 'erase' ? null : 'erase'))} className="flex-row items-center gap-1.5 active:opacity-70">
            <Icon name="eraser" size={15} color={brush === 'erase' ? C.sage : C.sub} />
            <Text className="text-[13px] font-medium" style={{ color: brush === 'erase' ? C.sage : C.sub }}>{t('cpos.erase')}</Text>
          </Pressable>
          <Pressable onPress={clearBoard} className="flex-row items-center gap-1.5 active:opacity-70">
            <Icon name="trash" size={14} color={C.sub} />
            <Text className="text-[13px] font-medium" style={{ color: C.sub }}>{t('cpos.clear')}</Text>
          </Pressable>
          <Pressable onPress={resetStart} className="flex-row items-center gap-1.5 active:opacity-70">
            <Icon name="retry" size={13} color={C.sub} />
            <Text className="text-[13px] font-medium" style={{ color: C.sub }}>{t('cpos.reset')}</Text>
          </Pressable>
        </View>
        <PrimaryButton onPress={analyze} icon="search">{t('cpos.analyze')}</PrimaryButton>
      </View>
    </Screen>
  );
}
