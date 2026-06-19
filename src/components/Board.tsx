// Board — 8×8 render with piece glyphs, coordinate labels, highlight/selected/last-move
// overlays, and an SVG arrow layer. Ported from the prototype (white's view).

import { useEffect, useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, Polygon, RadialGradient, Stop, SvgXml } from 'react-native-svg';
import { FILES } from '@/constants/chess';
import { C } from '@/constants/colors';
import { PIECE_SVG } from '@/constants/pieces';
import { squareTopLeft, squareXY } from '@/lib/board';
import type { PieceCode, Position, Square } from '@/types/chess';

const SLIDE_MS = 200;

export interface Arrow {
  from: Square;
  to: Square;
  color?: string;
  width?: number;
  glow?: boolean;
  opacity?: number;
  dashed?: boolean;
}

interface BoardProps {
  position: Position;
  size?: number;
  arrows?: Arrow[] | null;
  selected?: Square | null;
  highlight?: Square[] | null;
  moveDots?: Square[] | null; // legal destinations of the selected piece — shown as dots / capture rings
  lastMove?: { from: Square; to: Square } | null;
  check?: Square | null; // king's square to glow red when in check (Lichess-style)
  flip?: boolean; // render from Black's perspective (Black at the bottom)
  onSquarePress?: (sq: Square) => void;
  dark?: boolean;
}

export function Board({
  position, size = 320, arrows, selected, highlight, moveDots, lastMove, check, flip = false, onSquarePress, dark,
}: BoardProps) {
  const s = size / 8;
  const rows = useMemo(() => {
    const out: { sq: Square; isLight: boolean; r: number; f: number }[][] = [];
    // White's view: rank 8 → 1 top-to-bottom, files a → h. Flipped (Black's view): reverse both.
    const ranks = flip ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    const files = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (const r of ranks) {
      const row: { sq: Square; isLight: boolean; r: number; f: number }[] = [];
      for (const f of files) {
        const sq = FILES[f] + r;
        // a1 (f=0,r=1) is a DARK square; h1 is light. Light ⇔ (file+rank) is EVEN.
        row.push({ sq, isLight: (f + r) % 2 === 0, r, f });
      }
      out.push(row);
    }
    return out;
  }, [flip]);

  return (
    <View
      style={{
        width: size, height: size, borderRadius: 8, overflow: 'hidden',
        shadowColor: '#000', shadowOpacity: dark ? 0.5 : 0.18,
        shadowRadius: 22, shadowOffset: { width: 0, height: 6 },
      }}>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row' }}>
          {row.map(({ sq, isLight, r, f }, ci) => {
            const isSel = selected === sq;
            const isHl = highlight?.includes(sq);
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const labelColor = isLight ? C.boardDark : C.boardLight;
            return (
              <Pressable
                key={sq}
                onPress={onSquarePress ? () => onSquarePress(sq) : undefined}
                disabled={!onSquarePress}
                style={{ width: s, height: s, backgroundColor: isLight ? C.boardLight : C.boardDark, position: 'relative' }}>
                {isLast && <View style={{ position: 'absolute', inset: 0, backgroundColor: C.sage, opacity: 0.16 }} pointerEvents="none" />}
                {isHl && <View style={{ position: 'absolute', inset: 0, backgroundColor: C.amber, opacity: 0.28 }} pointerEvents="none" />}
                {isSel && (
                  <View style={{ position: 'absolute', inset: 0, borderWidth: 3, borderColor: C.sage }} pointerEvents="none" />
                )}
                {moveDots?.includes(sq) && (
                  position[sq]
                    ? <View pointerEvents="none" style={{ position: 'absolute', left: s * 0.04, top: s * 0.04, width: s * 0.92, height: s * 0.92, borderRadius: s, borderWidth: s * 0.08, borderColor: C.sage, opacity: 0.85 }} />
                    : <View pointerEvents="none" style={{ position: 'absolute', left: s * 0.34, top: s * 0.34, width: s * 0.32, height: s * 0.32, borderRadius: s * 0.16, backgroundColor: C.sage, opacity: 0.6 }} />
                )}
                {/* labels track the VISUAL left/bottom edges (ci/ri), so they stay correct when flipped */}
                {ci === 0 && (
                  <Text style={{ position: 'absolute', top: 2, left: 3, fontSize: s * 0.2, fontWeight: '600', color: labelColor, opacity: 0.9 }}>
                    {r}
                  </Text>
                )}
                {ri === 7 && (
                  <Text style={{ position: 'absolute', bottom: 1, right: 3, fontSize: s * 0.2, fontWeight: '600', color: labelColor, opacity: 0.9 }}>
                    {FILES[f]}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
      <CheckGlow square={check ?? null} size={size} flip={flip} />
      <PieceLayer position={position} squareSize={s} lastMove={lastMove} flip={flip} />
      <ArrowLayer size={size} arrows={arrows} flip={flip} />
    </View>
  );
}

// Red radial glow on the checked king's square — rendered UNDER the pieces so the king sits on top,
// matching Lichess' "in check" indicator.
function CheckGlow({ square, size, flip }: { square: Square | null; size: number; flip?: boolean }) {
  if (!square) return null;
  const { x, y } = squareXY(square, size, flip);
  const r = (size / 8) * 0.62;
  return (
    // Wrap the SVG in a pointerEvents="none" View — react-native-svg doesn't reliably honour
    // pointerEvents on <Svg> itself (iOS), so a full-board overlay would otherwise swallow taps.
    <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }} pointerEvents="none">
      <Svg width={size} height={size} pointerEvents="none">
        <Defs>
          <RadialGradient id="checkGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#E5402A" stopOpacity={0.92} />
            <Stop offset="55%" stopColor="#E5402A" stopOpacity={0.5} />
            <Stop offset="100%" stopColor="#E5402A" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={x} cy={y} r={r} fill="url(#checkGlow)" />
      </Svg>
    </View>
  );
}

// Pieces live in their own absolute layer above the squares so a sliding piece
// renders on top of every square it crosses. pointerEvents stays off so taps fall
// through to the square grid (which owns onSquarePress).
function PieceLayer({
  position, squareSize, lastMove, flip,
}: { position: Position; squareSize: number; lastMove?: { from: Square; to: Square } | null; flip?: boolean }) {
  const moveKey = lastMove ? lastMove.from + lastMove.to : '';
  return (
    <View style={{ position: 'absolute', inset: 0 }} pointerEvents="none">
      {Object.entries(position).map(([sq, piece]) => (
        <AnimatedPiece
          key={sq}
          piece={piece as PieceCode}
          size={squareSize}
          dest={squareTopLeft(sq, squareSize, flip)}
          from={lastMove?.to === sq && lastMove ? squareTopLeft(lastMove.from, squareSize, flip) : null}
          moveKey={moveKey}
        />
      ))}
    </View>
  );
}

// One piece sprite. When this square is the destination of the latest move, it
// starts at the move's origin and slides home; otherwise it just sits at `dest`.
function AnimatedPiece({
  piece, size, dest, from, moveKey,
}: {
  piece: PieceCode;
  size: number;
  dest: { left: number; top: number };
  from: { left: number; top: number } | null;
  moveKey: string;
}) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);

  useEffect(() => {
    if (!from) return;
    tx.value = from.left - dest.left;
    ty.value = from.top - dest.top;
    tx.value = withTiming(0, { duration: SLIDE_MS });
    ty.value = withTiming(0, { duration: SLIDE_MS });
    // Re-run only when the move changes; dest/from are derived from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveKey]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }],
  }));

  // A malformed piece code (from a corrupt/garbage scan) has no SVG — render nothing rather than
  // feed `undefined` to react-native-svg's XML parser, which crashes on it.
  const svg = PIECE_SVG[piece];
  if (!svg) return null;

  return (
    <Animated.View
      style={[
        {
          position: 'absolute', left: dest.left, top: dest.top, width: size, height: size,
          zIndex: from ? 2 : 1,
          shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 2.5, shadowOffset: { width: 0, height: 1.5 },
        },
        animStyle,
      ]}>
      <SvgXml xml={svg} width={size} height={size} />
    </Animated.View>
  );
}

function ArrowLayer({ size, arrows, flip }: { size: number; arrows?: Arrow[] | null; flip?: boolean }) {
  if (!arrows || !arrows.length) return null;
  return (
    // pointerEvents="none" on a wrapping View (NOT just on <Svg>, which iOS ignores) so this
    // full-board arrow overlay never swallows taps meant for the squares below (tap-to-move).
    <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }} pointerEvents="none">
    <Svg width={size} height={size} pointerEvents="none">
      {arrows.map((a, i) => {
        const from = squareXY(a.from, size, flip);
        const to = squareXY(a.to, size, flip);
        const dx = to.x - from.x, dy = to.y - from.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const w = a.width || size * 0.026;
        const head = w * 2.6;
        const sx = from.x + ux * (size / 8) * 0.34;
        const sy = from.y + uy * (size / 8) * 0.34;
        const ex = to.x - ux * head * 0.9;
        const ey = to.y - uy * head * 0.9;
        const px = -uy, py = ux;
        const color = a.color || C.sage;
        const tip = `${to.x - ux * head * 0.1},${to.y - uy * head * 0.1}`;
        const b1 = `${ex + px * head * 0.62},${ey + py * head * 0.62}`;
        const b2 = `${ex - px * head * 0.62},${ey - py * head * 0.62}`;
        return (
          <G key={i} opacity={a.opacity ?? 0.9}>
            <Line x1={sx} y1={sy} x2={ex} y2={ey} stroke={color} strokeWidth={w}
              strokeLinecap="round"
              strokeDasharray={a.dashed ? `${w * 1.4},${w * 1.4}` : undefined} />
            <Polygon points={`${tip} ${b1} ${b2}`} fill={color} />
          </G>
        );
      })}
    </Svg>
    </View>
  );
}
