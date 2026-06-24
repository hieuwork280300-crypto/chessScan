// PGN — Seven Tag Roster generation (ported from the prototype).

import { STD_FEN } from '@/constants/chess';
import type { Ply, SavedGame } from '@/types/chess';

export function formatPGNDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd}`;
}

export const isoFromPGNDate = (s: string) => (s || '').replace(/\./g, '-');
export const pgnDateFromISO = (s: string) => (s || '').replace(/-/g, '.');

function escapeTag(v: unknown): string {
  return String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

// Normalize UI result (½-½) to PGN disk format (1/2-1/2).
function pgnResult(r?: string): string {
  if (r === '½-½') return '1/2-1/2';
  return r || '*';
}

export function formatMoveList(plies: Ply[], result: string, startFen?: string): string {
  // Number from the start FEN's full-move + side, so a game begun mid-game or on Black's move
  // (the "play forward" feature) is written correctly (e.g. "10... Nf6 11. ...").
  const parts = startFen ? startFen.split(' ') : [];
  const startNo = parseInt(parts[5] || '1', 10) || 1;
  const startWhite = parts[1] !== 'b';
  let out = '';
  let mn = startNo;
  for (let i = 0; i < plies.length; i++) {
    const white = startWhite ? i % 2 === 0 : i % 2 === 1;
    if (white) {
      out += `${mn}. ${plies[i].san} `;
    } else {
      if (i === 0) out += `${mn}... `;
      out += `${plies[i].san} `;
      mn += 1;
    }
  }
  return (out + result).trim();
}

export function buildPGN(game: SavedGame): string {
  const result = pgnResult(game.result);
  const tags = [
    `[Event "${escapeTag(game.event || '?')}"]`,
    `[Site "${escapeTag(game.site || '?')}"]`,
    `[Date "${game.date || formatPGNDate(new Date())}"]`,
    `[Round "${escapeTag(game.round || '-')}"]`,
    `[White "${escapeTag(game.white || '?')}"]`,
    `[Black "${escapeTag(game.black || '?')}"]`,
    `[Result "${result}"]`,
  ];
  // Only tag a non-standard starting position (compare the placement field, so the full standard
  // start FEN doesn't trip it). A "play forward" game from a scanned mid-game position gets the tag.
  if (game.startFen && game.startFen.split(' ')[0] !== STD_FEN) {
    tags.push(`[FEN "${game.startFen}"]`);
    tags.push(`[SetUp "1"]`);
  }
  tags.push(`[Generator "ChessCopilot App v1.0"]`);
  const body = formatMoveList(game.plies || [], result, game.startFen);
  return tags.join('\n') + '\n\n' + body + '\n';
}
