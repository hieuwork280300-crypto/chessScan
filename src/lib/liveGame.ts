// Live OTB recording: turn a fresh board photo into the move(s) that were played since the last
// photo. We find the SHORTEST legal 1- or 2-ply sequence from the previous position whose resulting
// placement matches the new scan. The legality match is also the safety net: if nothing legal
// matches, the scan was misread (or too many moves passed) → the caller asks the user to re-scan,
// so a bad read never corrupts the game.
//
// IMPORTANT (anti-cheating): this only RECORDS moves. No engine eval / best-move is surfaced during
// a live game — analysis happens after the game in the Review screen.

import { Chess } from 'chess.js';

const placementOf = (fen: string): string => fen.split(' ')[0];

export interface InferResult {
  sans: string[]; // 0, 1, or 2 SAN moves played since the previous position
  fen: string;    // new full FEN after applying them
}

// `prevFen` = full FEN of the last known position. `newPlacement` = placement field (or full FEN)
// of the freshly recognized board. Returns the move(s) + new FEN, or null if no legal 1–2 ply
// sequence reaches the new placement.
export function inferMoves(prevFen: string, newScanFen: string): InferResult | null {
  const target = placementOf(newScanFen);

  let base: Chess;
  try { base = new Chess(prevFen); } catch { return null; }

  // No change — the same position was scanned twice.
  if (placementOf(base.fen()) === target) return { sans: [], fen: base.fen() };

  // 1-ply.
  for (const m1 of base.moves({ verbose: true })) {
    const c1 = new Chess(prevFen);
    c1.move(m1.san);
    if (placementOf(c1.fen()) === target) return { sans: [m1.san], fen: c1.fen() };
  }

  // 2-ply (you scanned after your move AND the opponent's reply).
  for (const m1 of base.moves({ verbose: true })) {
    const c1 = new Chess(prevFen);
    c1.move(m1.san);
    for (const m2 of c1.moves({ verbose: true })) {
      const c2 = new Chess(c1.fen());
      c2.move(m2.san);
      if (placementOf(c2.fen()) === target) return { sans: [m1.san, m2.san], fen: c2.fen() };
    }
  }

  return null;
}

// 180° rotation of a placement field — for when a live re-scan came in from the opposite side.
export function flipPlacementFen(fen: string): string {
  const cells: string[] = [];
  for (const rank of fen.split(' ')[0].split('/')) {
    for (const ch of rank) {
      if (/\d/.test(ch)) { for (let k = 0; k < Number(ch); k++) cells.push(''); }
      else cells.push(ch);
    }
  }
  cells.reverse(); // reversing the 64-square order is a 180° rotation (colours unchanged)
  const ranks: string[] = [];
  for (let r = 0; r < 8; r++) {
    let s = '', empty = 0;
    for (let f = 0; f < 8; f++) {
      const c = cells[r * 8 + f];
      if (!c) empty++;
      else { if (empty) { s += empty; empty = 0; } s += c; }
    }
    if (empty) s += empty;
    ranks.push(s || '8');
  }
  return ranks.join('/');
}

// Try the scan as-is, then 180°-rotated (a flipped re-scan): the legality match tells us which
// orientation is real without trusting the model's orientation guess.
export function inferMovesEitherWay(prevFen: string, newScanFen: string): InferResult | null {
  return inferMoves(prevFen, newScanFen) ?? inferMoves(prevFen, flipPlacementFen(newScanFen));
}
