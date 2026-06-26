// Open a scanned position / game on Chess.com's free analysis board — the Chess.com counterpart to
// lib/lichess. A position deep-links straight to the analysis board via the `fen` query param. Full
// games can't be imported through a public API (Chess.com has none, unlike Lichess' /api/import), so
// we copy the PGN and open the analysis board for the user to paste.

import { Linking } from 'react-native';
import { Chess } from 'chess.js';
import { buildPGN } from '@/lib/pgn';
import { copyText } from '@/lib/share';
import type { SavedGame } from '@/types/chess';

// Replay the game to its final position. Chess.com loads a FEN reliably via ?fen= (it has no public
// PGN-import URL), so this gives the analysis board a real position instead of a blank/login page.
function gameFinalFen(game: SavedGame): string {
  try {
    const c = new Chess(game.startFen || undefined);
    for (const p of game.plies ?? []) c.move({ from: p.from, to: p.to, promotion: p.promotion });
    return c.fen();
  } catch { return game.startFen || ''; }
}

export function chesscomAnalysisUrl(fen: string): string {
  // Chess.com's analysis board loads a position from the `fen` query param (URL-encoded).
  return `https://www.chess.com/analysis?fen=${encodeURIComponent(fen.trim())}&tab=analysis`;
}

// 'fen' → opened the analysis board directly with the position (position scan)
// 'pgn' → copied the PGN and opened the analysis board to paste into (no Chess.com import API)
export async function openInChessCom(opts: { fen?: string; game?: SavedGame }): Promise<'fen' | 'pgn'> {
  if (opts.game?.type === 'S' && opts.game.plies?.length) {
    // No public game-import API, so the full game can't be opened from a URL. Open the FINAL position on
    // the analysis board (reliable via ?fen=) and leave the complete PGN on the clipboard so the user can
    // "Load PGN" to step through every move — better than a blank board that needs a paste to show anything.
    await copyText(buildPGN(opts.game));
    await Linking.openURL(chesscomAnalysisUrl(gameFinalFen(opts.game)));
    return 'pgn';
  }
  await Linking.openURL(chesscomAnalysisUrl(opts.fen ?? ''));
  return 'fen';
}
