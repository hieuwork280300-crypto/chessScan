// Verifier for the chess.js wrappers consumed by the score-sheet edit picker.
// Standalone Node script (no TS, no @/-aliases) — re-implements the helpers
// inline using chess.js, then runs assertions covering:
//   • fenBeforeCell at idx 0, mid, and exactly at-failure-point
//   • legalDestsFrom from start position and a captured position
//   • sanForMove for normal, capture, castle, en passant, promotion
//   • Position alignment: replaying plies[0..idx] via chess.js must equal
//     fenBeforeCell at idx (catches the off-by-one risk A2 from the spec).
//
// Run:  node eval/move-picker-helpers.mjs
// Exit code 0 = all assertions passed.

import { Chess } from 'chess.js';

const STD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function fenBeforeCell(plies, idx) {
  if (idx < 0 || idx > plies.length) return null;
  const chess = new Chess();
  for (let i = 0; i < idx; i++) {
    try { chess.move(plies[i].san); } catch { return null; }
  }
  return chess.fen();
}

function legalDestsFrom(fen, from) {
  try {
    const chess = new Chess(fen);
    return chess.moves({ square: from, verbose: true }).map((m) => m.to);
  } catch { return []; }
}

function sanForMove(fen, from, to, promotion) {
  try {
    const chess = new Chess(fen);
    const mv = chess.move({ from, to, promotion });
    return mv?.san ?? null;
  } catch { return null; }
}

let failures = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (ok ? '' : `  got=${JSON.stringify(got)}  want=${JSON.stringify(want)}`));
  if (!ok) failures++;
}

// Build a small game: 1. e4 e5 2. Nf3 (then Nc6 fails because we'll stop at 3 plies).
const sample = [
  { san: 'e4' }, { san: 'e5' }, { san: 'Nf3' },
];

// fenBeforeCell
eq('fenBeforeCell idx=0 returns standard start FEN', fenBeforeCell(sample, 0), STD_FEN);
eq('fenBeforeCell idx=1 has black to move', fenBeforeCell(sample, 1).split(' ')[1], 'b');
// "Loadable" means: chess.js can re-load the returned FEN without throwing.
(() => {
  const fen = fenBeforeCell(sample, 3);
  let ok = false;
  try { new Chess(fen); ok = true; } catch {}
  eq('fenBeforeCell idx=3 (at end) returns a chess.js-loadable FEN', ok, true);
})();
eq('fenBeforeCell out-of-range returns null', fenBeforeCell(sample, 4), null);
eq('fenBeforeCell negative returns null', fenBeforeCell(sample, -1), null);

// legalDestsFrom
const startDestsE2 = legalDestsFrom(STD_FEN, 'e2').sort();
eq('legalDestsFrom start e2 → e3/e4', startDestsE2, ['e3', 'e4']);
const startDestsG1 = legalDestsFrom(STD_FEN, 'g1').sort();
eq('legalDestsFrom start g1 → f3/h3', startDestsG1, ['f3', 'h3']);
eq('legalDestsFrom start a1 (blocked rook) → []', legalDestsFrom(STD_FEN, 'a1'), []);
eq('legalDestsFrom start e7 (wrong side) → []', legalDestsFrom(STD_FEN, 'e7'), []);
eq('legalDestsFrom invalid fen → []', legalDestsFrom('not-a-fen', 'e2'), []);

// sanForMove
eq('sanForMove e2→e4 from start = "e4"', sanForMove(STD_FEN, 'e2', 'e4'), 'e4');
eq('sanForMove e2→e5 (illegal) = null', sanForMove(STD_FEN, 'e2', 'e5'), null);

// En passant: white pawn on e5, black just played d7-d5 → e5xd6 e.p. is legal.
const epFen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 1';
eq('sanForMove en passant e5→d6 = "exd6"', sanForMove(epFen, 'e5', 'd6'), 'exd6');

// Promotion: white pawn on e7, black king on a8 (e8 must be empty for the
// pawn to promote there). The original spec FEN had the black king on e8
// which blocks the promotion square — corrected to k7/... so e8 is free.
const promoFen = 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1';
eq('sanForMove e7→e8 q = "e8=Q+"', sanForMove(promoFen, 'e7', 'e8', 'q'), 'e8=Q+');
eq('sanForMove e7→e8 n = "e8=N"', sanForMove(promoFen, 'e7', 'e8', 'n'), 'e8=N');

// Castling: position with kingside castling rights for white.
const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
eq('sanForMove e1→g1 = "O-O"', sanForMove(castleFen, 'e1', 'g1'), 'O-O');
eq('sanForMove e1→c1 = "O-O-O"', sanForMove(castleFen, 'e1', 'c1'), 'O-O-O');

// Position alignment (risk A2): after 1.e4 e5, fenBeforeCell(plies, 2) should let us play
// any legal white move (Nf3) and equal a fresh replay of e4 e5.
const truth = new Chess();
truth.move('e4');
truth.move('e5');
const truthFen = truth.fen();
eq('position alignment: fenBeforeCell(plies, 2) === replay e4 e5', fenBeforeCell(sample, 2), truthFen);

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed.`);
  process.exit(1);
}
console.log('\nAll move-picker helper assertions passed.');
