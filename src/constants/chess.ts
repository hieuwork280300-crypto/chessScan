// Chess constants — FENs, files, piece glyphs.

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

// Piece art now lives in @/constants/pieces (Cburnett SVG set). Names stay here.
export const PIECE_NAME: Record<string, string> = {
  K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'Pawn',
};

export const STD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
export const STARTING_FEN = `${STD_FEN} w KQkq - 0 1`;

// Search depth per use — ONE place to tune the analysis depth ↔ speed trade-off. A SINGLE search (you
// wait on one result) can afford deep, smart analysis cheaply; the whole-game GRADE loop runs one
// search per ply, so it stays moderate (keepHash keeps it fast). The native engine is ~125ms at depth
// 11 on a recent phone, so there's lots of headroom now. Higher = smarter but slower — watch the dev
// overlay's last-search ms to feel the cost. Rough cost: each +2 depth ≈ ×2–3 time.
export const ENGINE_DEPTH = {
  scan: 14, // position scan → best move + lines (single search; modest bump over the cool baseline)
  play: 13, // /play suggestion after each move (single; snappy baseline)
  better: 14, // "better moves" when you tap a graded move (single, on-demand drill-down)
  grade: 11, // whole-game grading overview — the N-search loop, the heat-sensitive one: KEEP LOW
  step: 10, // eval bar when stepping through plies (single, quick)
} as const;

// Demo positions used by the prototype art + scan flow.
// Busy Giuoco Piano (Italian) middlegame, White to move. Best = d4 break.
export const SCAN_FEN = 'r1bq1rk1/1pp2ppp/p1np1n2/2b1p3/2B1P3/2PP1N1P/PP3PP1/RNBQR1K1';
// Kasparov–Topalov, Wijk aan Zee 1999, before 24.Rxd4 (immortal rook sacrifice).
export const KT99_FEN = 'b2r3r/k4p1p/p2q1np1/NppP4/3p1Q2/P4PPB/1PP4P/1K1RR3';
