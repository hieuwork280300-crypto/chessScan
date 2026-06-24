// Open a scanned position / game on Chess.com's free analysis board — the Chess.com counterpart to
// lib/lichess. A position deep-links straight to the analysis board via the `fen` query param. Full
// games can't be imported through a public API (Chess.com has none, unlike Lichess' /api/import), so
// we copy the PGN and open the analysis board for the user to paste.

import { Linking } from 'react-native';
import { buildPGN } from '@/lib/pgn';
import { copyText } from '@/lib/share';
import type { SavedGame } from '@/types/chess';

export function chesscomAnalysisUrl(fen: string): string {
  // Chess.com's analysis board loads a position from the `fen` query param (URL-encoded).
  return `https://www.chess.com/analysis?fen=${encodeURIComponent(fen.trim())}&tab=analysis`;
}

// 'fen' → opened the analysis board directly with the position (position scan)
// 'pgn' → copied the PGN and opened the analysis board to paste into (no Chess.com import API)
export async function openInChessCom(opts: { fen?: string; game?: SavedGame }): Promise<'fen' | 'pgn'> {
  if (opts.game?.type === 'S' && opts.game.plies?.length) {
    await copyText(buildPGN(opts.game));
    await Linking.openURL('https://www.chess.com/analysis');
    return 'pgn';
  }
  await Linking.openURL(chesscomAnalysisUrl(opts.fen ?? ''));
  return 'fen';
}
