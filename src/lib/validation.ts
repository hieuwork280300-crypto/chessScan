// Score-sheet validation — replay recognized SAN moves through chess.js (the single source of
// truth for legality). Cascade-aware: the FIRST illegal move is flagged with legal suggestions
// and replay stops there (a wrong move makes everything after it look illegal).

import { Chess, type Move as CjsMove, type Square as CjsSquare } from 'chess.js';
import { posToFen } from '@/lib/board';
import type { Ply, Position, Square } from '@/types/chess';
import type { SheetMove } from '@/lib/recognition';

// Score sheets are written in many languages. Russian "К" (Конь) and German "S" (Springer) both
// mean Knight; German L/T/D = Bishop/Rook/Queen. A recognized or hand-typed move may use these
// letters, and captures are sometimes written without "x". Try sensible variants, lowest-surprise
// first (the move exactly as written), and let chess.js pick the one that's actually legal.
const PIECE_ALIASES: Record<string, string> = { S: 'N', L: 'B', T: 'R', D: 'Q' };

// Normalize a raw SAN read for matching: strip annotations and map Cyrillic look-alike piece
// letters to Latin. Russian sheets write К(онь)=knight, С(лон)=bishop, Л(адья)=rook, Ф(ерзь)=queen;
// the capture × and castling О are also often Cyrillic. Files/ranks are left untouched.
function normSan(raw: string): string {
  return raw.trim().replace(/[+#!?]+$/, '')
    .replace(/^[Кк]/, 'K').replace(/^[Сс]/, 'B').replace(/^[Лл]/, 'R').replace(/^[Фф]/, 'Q')
    .replace(/[Хх]/g, 'x').replace(/[Оо]/g, 'O');
}

const cleanSan = (s: string): string => s.trim().replace(/[+#!?]+$/, '');

function moveVariants(raw: string): string[] {
  const base = normSan(raw);
  if (!base) return [];
  const heads = new Set<string>([base]);
  const c0 = base[0];
  const rest = base.slice(1);
  // Case-insensitive piece head: a typed/OCR'd lower-case piece letter is the piece, not a file
  // (none of k/n/r/q is a file a–h). 'b' is BOTH the bishop and the b-file, so try both. A leading
  // K/k may be a Russian knight, so try King AND Knight.
  if (c0 === 'K' || c0 === 'k') { heads.add('K' + rest); heads.add('N' + rest); }
  else if (c0 === 'n') heads.add('N' + rest);
  else if (c0 === 'r') heads.add('R' + rest);
  else if (c0 === 'q') heads.add('Q' + rest);
  else if (c0 === 'b' || c0 === 'B') { heads.add('B' + rest); heads.add('b' + rest); }
  const alias = PIECE_ALIASES[c0.toUpperCase()];
  if (alias) heads.add(alias + rest);
  const out = new Set<string>();
  for (const h of heads) {
    out.add(h);
    if (h.includes('x')) out.add(h.replace('x', ''));
    else {
      const m = h.match(/^([NBRQK][a-h]?[1-8]?)([a-h][1-8])/);
      if (m) out.add(`${m[1]}x${m[2]}${h.slice(m[0].length)}`);
    }
  }
  return [...out];
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

// Chess's tight rule structure is a free spell-checker: an illegal OCR read is often a 1-char slip
// from a legal move ("Nf5"→"Nf3"). Pick the nearest legal move by edit distance, but ONLY when it's
// confidently the right one — close enough AND clearly beating the runner-up — so we never silently
// invent a different move. Ambiguous/far → return null and let the move stay flagged for the user.
function nearestLegalMove(chess: Chess, raw: string): string | null {
  const target = normSan(raw);
  if (target.length < 2) return null;
  const legal = chess.moves();
  if (!legal.length) return null;
  const scored = legal
    .map((mv) => ({ mv, d: levenshtein(cleanSan(mv), target) }))
    .sort((a, b) => a.d - b.d);
  const best = scored[0];
  const second = scored[1];
  const len = Math.max(target.length, cleanSan(best.mv).length);
  const maxDist = Math.max(1, Math.floor(len * 0.34)); // ~1 edit for short SAN, 2 for longer
  if (best.d > maxDist) return null;                 // nothing close → don't guess
  if (second && second.d - best.d < 1) return null;  // a tie → too ambiguous to auto-fix
  return best.mv;
}

// Legal moves ranked by closeness to what was read/typed — a far better "did you mean" than the
// first three legal moves (e.g. "Kf3"/"Кf3" → "Nf3", not "a3"). Falls back to the first few if the
// input is too short to rank.
function suggestMoves(chess: Chess, raw: string): string[] {
  const target = normSan(raw);
  const legal = chess.moves();
  if (target.length < 2) return legal.slice(0, 3);
  return legal
    .map((mv) => ({ mv, d: levenshtein(cleanSan(mv), target) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map((x) => x.mv);
}

// Apply the first reading chess.js accepts (mutates the board on success). `corrected` = we had to
// fuzzy-fix an illegal read to a legal move, so the caller should flag it for the user to verify.
function resolveMove(chess: Chess, raw: string): { mv: CjsMove; corrected: boolean } | null {
  for (const v of moveVariants(raw)) {
    try { return { mv: chess.move(v), corrected: false }; } catch { /* try the next variant */ }
  }
  const guess = nearestLegalMove(chess, raw);
  if (guess) {
    try { return { mv: chess.move(guess), corrected: true }; } catch { /* shouldn't happen */ }
  }
  return null;
}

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

// 'pending' = a recognized move after the first illegal one — can't be replayed/validated until
// the earlier error is fixed, but still shown so the whole sheet is visible (not truncated).
export type MoveFlag = 'ok' | 'uncertain' | 'invalid' | 'pending';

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
export function fenAtPly(plies: Ply[], n: number, startFen?: string): string {
  // startFen lets a game begin from a scanned mid-game position (the "play forward" feature), not
  // just the standard start. Falls back to the standard start (score sheets).
  let chess: Chess;
  try { chess = startFen ? new Chess(startFen) : new Chess(); } catch { chess = new Chess(); }
  for (let i = 0; i < Math.min(n, plies.length); i++) {
    try { chess.move(plies[i].san); } catch { break; }
  }
  return chess.fen();
}

// ── Move-picker helpers ──────────────────────────────────────────────────────
// Used by the score-sheet edit modal's tap-to-pick board. All three are thin
// wrappers over chess.js so the modal never imports chess.js directly.

// FEN of the position right BEFORE the cell at index `idx` in cells[] would be
// applied. For idx === 0 returns the standard start FEN. For idx > plies.length
// (cells past the first illegal move — "pending") the position is unknown and
// we return null; callers must show a text-only fallback. For idx === plies.length
// (the failing cell itself) returns the FEN at the failure point so the picker
// can offer the right legal moves there.
export function fenBeforeCell(plies: Ply[], idx: number): string | null {
  if (idx < 0 || idx > plies.length) return null;
  const chess = new Chess();
  for (let i = 0; i < idx; i++) {
    try {
      chess.move(plies[i].san);
    } catch {
      if (__DEV__) {
        console.warn('[fenBeforeCell] illegal ply during replay', { idx, i, san: plies[i].san });
      }
      return null;
    }
  }
  return chess.fen();
}

// Destination squares for whichever piece sits on `from` in `fen`. Empty list
// when the square is empty, holds an opponent's piece (chess.js filters by
// side-to-move), or the piece has no legal moves. Single source of truth = chess.js.
export function legalDestsFrom(fen: string, from: Square): Square[] {
  try {
    const chess = new Chess(fen);
    return chess.moves({ square: from as CjsSquare, verbose: true }).map((m) => m.to as Square);
  } catch {
    return [];
  }
}

// Canonical chess.js SAN for a from→to move, with optional promotion piece.
// Returns null when the move is illegal — callers should show an overlay for
// promotion ambiguity (rank 1/8 + pawn) before calling without `promotion`.
export function sanForMove(
  fen: string,
  from: Square,
  to: Square,
  promotion?: 'q' | 'r' | 'b' | 'n',
): string | null {
  try {
    const chess = new Chess(fen);
    const mv = chess.move({ from, to, promotion });
    return mv.san;
  } catch {
    return null;
  }
}

export function validateSheet(moves: SheetMove[], uncertain: number[] = [], result?: string): ValidatedSheet {
  const chess = new Chess();
  const plies: Ply[] = [];
  const cells: MoveCell[] = [];
  let firstError: number | null = null;

  for (const m of moves) {
    for (const side of ['w', 'b'] as const) {
      const san = side === 'w' ? m.white : m.black;
      // Skip empties AND any non-string: a malformed model field must never reach the SAN string ops
      // below (raw.trim()), which would throw and abort the whole sheet.
      if (typeof san !== 'string' || !san.trim()) continue;
      // Once we've hit an illegal move the position is unknown, so we can't replay further — but
      // still list the remaining recognized moves (pending) so the whole sheet stays visible.
      if (firstError !== null) {
        cells.push({ moveNumber: m.moveNumber, side, san, flag: 'pending' });
        continue;
      }
      const flaggedUncertain = uncertain.includes(m.moveNumber);
      const res = resolveMove(chess, san);
      if (res) {
        const mv = res.mv;
        const ply: Ply = {
          from: mv.from as Square, to: mv.to as Square, san: mv.san, color: mv.color,
          name: friendlyName(mv.san, mv.piece, mv.to),
        };
        if (mv.flags.includes('e')) ply.remove = (mv.to[0] + mv.from[1]) as Square;
        if (mv.flags.includes('k')) ply.rook = mv.color === 'w' ? ['h1', 'f1'] : ['h8', 'f8'];
        if (mv.flags.includes('q')) ply.rook = mv.color === 'w' ? ['a1', 'd1'] : ['a8', 'd8'];
        if (mv.promotion) ply.promotion = mv.promotion;
        plies.push(ply);
        // Auto-corrected reads are surfaced as 'uncertain' (amber) so the user can confirm the fix.
        cells.push({ moveNumber: m.moveNumber, side, san: mv.san, flag: (res.corrected || flaggedUncertain) ? 'uncertain' : 'ok' });
      } else {
        firstError = plies.length;
        cells.push({ moveNumber: m.moveNumber, side, san: san ?? '?', flag: 'invalid', suggest: suggestMoves(chess, san) });
      }
    }
  }
  return { plies, cells, firstError, result };
}
