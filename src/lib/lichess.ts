// Open a scanned position / game in Lichess' free analysis board — a top competitor feature
// ("don't trap the game inside the app"). Positions deep-link straight to the analysis board; full
// games are pushed through Lichess' public Import API, which returns a game URL we open DIRECTLY
// (no manual paste). We fall back to copy-PGN + the paste page only if the API call fails.

import { Linking } from 'react-native';
import { buildPGN } from '@/lib/pgn';
import { copyText } from '@/lib/share';
import type { SavedGame } from '@/types/chess';

export function lichessAnalysisUrl(fen: string): string {
  // Lichess accepts the FEN in the path with spaces as underscores; slashes stay as-is.
  return `https://lichess.org/analysis/${fen.trim().replace(/ /g, '_')}`;
}

// 'fen'    → opened the analysis board directly (position scan)
// 'import' → imported the game via the API and opened it directly on Lichess (seamless, no paste)
// 'pgn'    → API failed; copied the PGN and opened the paste importer (caller shows a hint)
export async function openInLichess(opts: { fen?: string; game?: SavedGame }): Promise<'fen' | 'import' | 'pgn'> {
  if (opts.game?.type === 'S' && opts.game.plies?.length) {
    const pgn = buildPGN(opts.game);
    // Public Import API → returns { url } for the imported game; open it straight away (the game
    // loads on Lichess' board with computer analysis available). No login needed; rate-limited.
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch('https://lichess.org/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: `pgn=${encodeURIComponent(pgn)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { url?: string };
        if (data.url) { await Linking.openURL(data.url); return 'import'; }
      }
    } catch { /* fall through to the copy + paste flow */ }
    await copyText(pgn);
    await Linking.openURL('https://lichess.org/paste');
    return 'pgn';
  }
  await Linking.openURL(lichessAnalysisUrl(opts.fen ?? ''));
  return 'fen';
}
