// Open a scanned position / game in Lichess' free analysis board — a top competitor feature
// ("don't trap the game inside the app"). Positions deep-link straight to the analysis board;
// full games can't be GET-prefilled, so we copy the PGN and open Lichess' paste importer.

import { Linking } from 'react-native';
import { buildPGN } from '@/lib/pgn';
import { copyText } from '@/lib/share';
import type { SavedGame } from '@/types/chess';

export function lichessAnalysisUrl(fen: string): string {
  // Lichess accepts the FEN in the path with spaces as underscores; slashes stay as-is.
  return `https://lichess.org/analysis/${fen.trim().replace(/ /g, '_')}`;
}

// Returns 'fen' if it opened the analysis board directly, or 'pgn' if it copied the game and
// opened the paste importer (so the caller can show the right hint).
export async function openInLichess(opts: { fen?: string; game?: SavedGame }): Promise<'fen' | 'pgn'> {
  if (opts.game?.type === 'S' && opts.game.plies?.length) {
    await copyText(buildPGN(opts.game));
    await Linking.openURL('https://lichess.org/paste');
    return 'pgn';
  }
  await Linking.openURL(lichessAnalysisUrl(opts.fen ?? ''));
  return 'fen';
}
