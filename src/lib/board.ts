// Board logic — FEN parsing, move application, square geometry, eval formatting.
// Pure functions, no rendering. (chess.js will back the real flows later;
// this mirrors the prototype's lightweight model for display + mock data.)

import { Chess } from 'chess.js';
import { FILES } from '@/constants/chess';
import type { Ply, Position, Square } from '@/types/chess';

// True if `fen` is a legal, loadable position (chess.js is the source of truth). Used to guard
// against corrupt saved games / malformed recognition output before we render or analyze them.
export function isValidFen(fen?: string): boolean {
  if (!fen) return false;
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function fenToPos(fen: string): Position {
  const rows = fen.split(' ')[0].split('/');
  const pos: Position = {};
  rows.forEach((row, ri) => {
    const rank = 8 - ri;
    let fi = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        fi += +ch;
      } else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        pos[FILES[fi] + rank] = color + ch.toUpperCase();
        fi++;
      }
    }
  });
  return pos;
}

export function applyMove(pos: Position, m: Ply): Position {
  const np: Position = { ...pos };
  const moving = np[m.from];
  np[m.to] = moving;
  delete np[m.from];
  if (m.remove) delete np[m.remove];           // en passant
  if (m.promotion && moving) np[m.to] = moving[0] + m.promotion.toUpperCase();
  if (m.rook) {                                 // castling
    np[m.rook[1]] = np[m.rook[0]];
    delete np[m.rook[0]];
  }
  return np;
}

// White's view: rank 8 top, a-file left. Returns center of a square in px.
export function squareXY(sq: Square, sz: number, flip = false): { x: number; y: number } {
  const file = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rank = parseInt(sq[1], 10);
  const s = sz / 8;
  const col = flip ? 7 - file : file;
  const rowIx = flip ? rank - 1 : 8 - rank;
  return { x: (col + 0.5) * s, y: (rowIx + 0.5) * s };
}

// Top-left corner of a square in px (for absolutely-placed piece sprites). flip = Black's view.
export function squareTopLeft(sq: Square, squareSize: number, flip = false): { left: number; top: number } {
  const file = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rank = parseInt(sq[1], 10);
  const col = flip ? 7 - file : file;
  const rowIx = flip ? rank - 1 : 8 - rank;
  return { left: col * squareSize, top: rowIx * squareSize };
}

// Fold plies onto a starting position; returns array of length plies.length + 1.
export function computeLinePositions(startPos: Position, plies: Ply[]): Position[] {
  const out: Position[] = [startPos];
  let cur = startPos;
  for (const m of plies) {
    cur = applyMove(cur, m);
    out.push(cur);
  }
  return out;
}

// Castling availability inferred from piece placement: a side keeps a castling right only when
// its king AND the matching rook still sit on their home squares. Far better than hardcoding '-'
// (which made the engine refuse to suggest O-O for freshly-scanned opening positions). En passant
// can't be inferred from a static snapshot, so it stays '-'.
export function inferCastling(pos: Position): string {
  let s = '';
  if (pos['e1'] === 'wK') {
    if (pos['h1'] === 'wR') s += 'K';
    if (pos['a1'] === 'wR') s += 'Q';
  }
  if (pos['e8'] === 'bK') {
    if (pos['h8'] === 'bR') s += 'k';
    if (pos['a8'] === 'bR') s += 'q';
  }
  return s || '-';
}

// Position → full FEN (placement + turn + inferred castling). Halfmove/fullmove default to a
// fresh count — fine for engine analysis of a scanned snapshot (we don't know the real history).
export function posToFen(pos: Position, turn: 'w' | 'b' = 'w'): string {
  const safe = pos ?? {};
  const ranks: string[] = [];
  for (let r = 8; r >= 1; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = safe[FILES[f] + r];
      // Only accept a well-formed 2-char code ('wK'); anything else is treated as empty so a
      // corrupt Position can never crash FEN generation (it would just read as fewer pieces).
      if (!piece || typeof piece !== 'string' || piece.length < 2) {
        empty++;
      } else {
        if (empty) { row += empty; empty = 0; }
        const letter = piece[1];
        row += piece[0] === 'w' ? letter.toUpperCase() : letter.toLowerCase();
      }
    }
    if (empty) row += empty;
    ranks.push(row);
  }
  return `${ranks.join('/')} ${turn} ${inferCastling(safe)} - 0 1`;
}

// Compact eval: +0.4 / −1.2 / 0.0
export function fmtCp(cp: number): string {
  const v = Math.abs(cp / 100).toFixed(1);
  if (cp > 0) return '+' + v;
  if (cp < 0) return '−' + v;
  return '0.0';
}

// Engine cp is always White-perspective; flip it to the moving side's point of view so a winning
// position reads positive/green regardless of who is to move (the player IS the side to move).
export function evalForMover(cp: number, mover: 'w' | 'b'): number {
  return mover === 'b' ? -cp : cp;
}

// White's win-share 0..100 from centipawns (logistic), for the eval bar.
export function whiteShare(cp: number, scoreMate?: number): number {
  if (scoreMate !== undefined && scoreMate !== null) return scoreMate > 0 ? 100 : 0;
  return (1 / (1 + Math.exp(-cp / 350))) * 100;
}
