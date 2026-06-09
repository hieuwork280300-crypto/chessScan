// Score-sheet validation — replay recognized SAN moves through chess.js (the single source of
// truth for legality). Cascade-aware: the FIRST illegal move is flagged with legal suggestions
// and replay stops there (a wrong move makes everything after it look illegal).

import { Chess } from 'chess.js';
import { posToFen } from '@/lib/board';
import type { Ply, Position, Square } from '@/types/chess';
import type { SheetMove } from '@/lib/recognition';

// ── Position sanity check ─────────────────────────────────────────────────────
// Catches recognition mistakes (3 knights, 2 kings, a pawn on rank 1, touching kings, the wrong
// side left in check) so the user can fix them on the Confirm screen before analyzing. Messages
// are returned as i18n codes (+ params) so the screen can render EN/VN.
export interface PositionIssue { code: string; params?: Record<string, string | number> }
export interface PositionIssues { errors: PositionIssue[]; warnings: PositionIssue[] }

function fileIdx(sq: string): number { return sq.charCodeAt(0) - 97; }      // 'a'→0
function rankIdx(sq: string): number { return parseInt(sq[1], 10) - 1; }     // '1'→0
function adjacent(a: string, b: string): boolean {
  return Math.max(Math.abs(fileIdx(a) - fileIdx(b)), Math.abs(rankIdx(a) - rankIdx(b))) === 1
    || (fileIdx(a) === fileIdx(b) && rankIdx(a) === rankIdx(b)); // same square handled elsewhere
}

export function positionIssues(pos: Position, turn: 'w' | 'b' = 'w'): PositionIssues {
  const errors: PositionIssue[] = [];
  const warnings: PositionIssue[] = [];
  const values = Object.values(pos);
  const n = (color: 'w' | 'b', piece: string) => values.filter((p) => p === color + piece).length;

  for (const color of ['w', 'b'] as const) {
    const K = n(color, 'K'), Q = n(color, 'Q'), R = n(color, 'R'), B = n(color, 'B'), N = n(color, 'N'), P = n(color, 'P');
    if (K === 0) errors.push({ code: 'issue.noKing', params: { side: color } });
    else if (K > 1) errors.push({ code: 'issue.manyKings', params: { side: color, n: K } });
    if (P > 8) errors.push({ code: 'issue.manyPawns', params: { side: color, n: P } });
    const total = K + Q + R + B + N + P;
    if (total > 16) errors.push({ code: 'issue.manyPieces', params: { side: color, n: total } });
    // Extra non-pawn pieces must come from promoted pawns; each needs a missing pawn.
    const extra = Math.max(0, Q - 1) + Math.max(0, R - 2) + Math.max(0, B - 2) + Math.max(0, N - 2);
    if (extra > Math.max(0, 8 - P)) warnings.push({ code: 'issue.tooManyType', params: { side: color } });
  }
  for (const [sq, p] of Object.entries(pos)) {
    if (p[1] === 'P' && (sq[1] === '1' || sq[1] === '8')) {
      errors.push({ code: 'issue.pawnBackRank', params: { sq } });
    }
  }

  // King adjacency (B5) — illegal if the two kings touch.
  const wk = Object.keys(pos).find((s) => pos[s] === 'wK');
  const bk = Object.keys(pos).find((s) => pos[s] === 'bK');
  if (wk && bk && adjacent(wk, bk)) errors.push({ code: 'issue.kingsAdjacent' });

  // Wrong side in check (B6) — if the side NOT to move is in check, the position is illegal and
  // the engine will reject it. Detect by loading the placement with the opponent to move: if they
  // come up in check, then in the real position they're checked while it isn't their turn.
  if (!errors.length && wk && bk) {
    try {
      const c = new Chess();
      c.load(posToFen(pos, turn === 'w' ? 'b' : 'w'));
      if (c.inCheck()) errors.push({ code: 'issue.sideInCheck', params: { side: turn === 'w' ? 'b' : 'w' } });
    } catch { /* unloadable placement — gross errors above already cover it */ }
  }

  return { errors, warnings };
}

export type MoveFlag = 'ok' | 'uncertain' | 'invalid';

export interface MoveCell {
  moveNumber: number;
  side: 'w' | 'b';
  san: string;
  flag: MoveFlag;
  suggest?: string[]; // legal alternatives at the failing position
}

export interface ValidatedSheet {
  plies: Ply[];           // legal plies (up to the first error)
  cells: MoveCell[];      // per-move flags for the grid
  firstError: number | null; // ply index of the first illegal move, or null
  result?: string;
}

const PIECE_NAME: Record<string, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

function friendlyName(san: string, piece: string, to: string): string {
  if (san.startsWith('O-O-O')) return 'Castles queenside';
  if (san.startsWith('O-O')) return 'Castles kingside';
  return `${PIECE_NAME[piece] ?? 'Piece'} to ${to}`;
}

// FEN after replaying the first `n` plies of a game (for per-move engine eval).
export function fenAtPly(plies: Ply[], n: number): string {
  const chess = new Chess();
  for (let i = 0; i < Math.min(n, plies.length); i++) {
    try { chess.move(plies[i].san); } catch { break; }
  }
  return chess.fen();
}

export function validateSheet(moves: SheetMove[], uncertain: number[] = [], result?: string): ValidatedSheet {
  const chess = new Chess();
  const plies: Ply[] = [];
  const cells: MoveCell[] = [];
  let firstError: number | null = null;

  for (const m of moves) {
    for (const side of ['w', 'b'] as const) {
      const san = side === 'w' ? m.white : m.black;
      if (!san) continue;
      const flaggedUncertain = uncertain.includes(m.moveNumber);
      try {
        const mv = chess.move(san);
        const ply: Ply = {
          from: mv.from as Square, to: mv.to as Square, san: mv.san, color: mv.color,
          name: friendlyName(mv.san, mv.piece, mv.to),
        };
        if (mv.flags.includes('e')) ply.remove = (mv.to[0] + mv.from[1]) as Square;
        if (mv.flags.includes('k')) ply.rook = mv.color === 'w' ? ['h1', 'f1'] : ['h8', 'f8'];
        if (mv.flags.includes('q')) ply.rook = mv.color === 'w' ? ['a1', 'd1'] : ['a8', 'd8'];
        if (mv.promotion) ply.promotion = mv.promotion;
        plies.push(ply);
        cells.push({ moveNumber: m.moveNumber, side, san: mv.san, flag: flaggedUncertain ? 'uncertain' : 'ok' });
      } catch {
        firstError = plies.length;
        cells.push({ moveNumber: m.moveNumber, side, san: san ?? '?', flag: 'invalid', suggest: chess.moves().slice(0, 3) });
        return { plies, cells, firstError, result };
      }
    }
  }
  return { plies, cells, firstError, result };
}
