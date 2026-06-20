// Shared scan pipeline: image uri → recognize → store → route to the right confirm screen.
// Used by both the camera screen (capture/scanner) and the gallery crop screen so the
// recognition + navigation logic lives in one place. Throws on recognition failure; callers
// wrap in try/catch to surface a user-facing error.

import { router } from 'expo-router';
import { recognizePosition, recognizeScoreSheet, type ScanStage, type SheetMove } from '@/lib/recognition';
import { validateSheet } from '@/lib/validation';
import { getScan, setScan } from '@/lib/scanStore';
import { getLive, appendLive, setLiveBase } from '@/lib/liveStore';
import { inferMovesEitherWay } from '@/lib/liveGame';
import { checkScan, recordScan, ScanLimitError } from '@/lib/scanLimit';

// Flatten a move table to an ordered SAN list (white, black, white, …) — robust to a page that
// ends on a white-only move, so chaining pages never mis-pairs at the seam.
function movesToPlies(moves: SheetMove[]): string[] {
  const out: string[] = [];
  for (const m of moves) {
    if (m.white) out.push(m.white);
    if (m.black) out.push(m.black);
  }
  return out;
}
function pliesToMoves(plies: string[]): SheetMove[] {
  const out: SheetMove[] = [];
  for (let i = 0; i < plies.length; i += 2) {
    out.push({ moveNumber: i / 2 + 1, white: plies[i], black: plies[i + 1] });
  }
  return out;
}

// Live OTB recording: recognize the board, infer the move(s) played since the last scan, append
// them to the running game, and return to the Live screen. Throws on a misread (no legal 1–2 ply
// sequence matches) so the caller can ask the user to re-scan — a bad read never enters the game.
export async function processLiveScan(uri: string | undefined, onStage?: (s: ScanStage) => void, imageBase64?: string): Promise<void> {
  const live = getLive();
  if (!live) { router.replace('/live'); return; }
  const gate = await checkScan();
  if (!gate.ok) throw new ScanLimitError(gate.canUpgrade);
  const r = await recognizePosition(uri, onStage, imageBase64);
  if (!r.mock) await recordScan();
  // First scan establishes the starting position; later scans must be a legal 1–2 ply diff.
  if (!live.currentFen) {
    setLiveBase(r.fen);
    router.replace('/live');
    return;
  }
  const res = inferMovesEitherWay(live.currentFen, r.fen);
  if (!res || res.sans.length === 0) throw new Error('live: move not recognized');
  appendLive(res.sans, res.fen);
  router.replace('/live');
}

export async function processScan(
  uri: string | undefined,
  isSheet: boolean,
  onStage?: (s: ScanStage) => void,
  append = false,
  imageBase64?: string,
): Promise<void> {
  const gate = await checkScan();
  if (!gate.ok) throw new ScanLimitError(gate.canUpgrade);
  if (isSheet) {
    const r = await recognizeScoreSheet(uri, onStage, imageBase64);
    if (!r.mock) await recordScan();
    let moves = r.moves;
    let uncertain = r.uncertain;
    let result = r.result;
    let meta = r.meta;

    // Multi-page merge: chain this page's moves onto the game scanned so far (a long game often
    // spans two sheets / front+back). Renumber sequentially so the grid + validation stay correct.
    const prev = append ? getScan() : null;
    if (prev?.mode === 'sheet' && !prev.mock && prev.sheetMoves?.length) {
      const prevPlies = movesToPlies(prev.sheetMoves);
      moves = pliesToMoves([...prevPlies, ...movesToPlies(r.moves)]);
      const offset = Math.floor(prevPlies.length / 2);
      uncertain = [...(prev.uncertainMoves ?? []), ...r.uncertain.map((n) => n + offset)];
      result = r.result && r.result !== '*' ? r.result : prev.result; // a later page carries the result
      meta = prev.sheetMeta ?? r.meta; // the header lives on page 1
    }

    const v = validateSheet(moves, uncertain, result);
    setScan({
      mode: 'sheet', imageUri: uri, plies: v.plies, cells: v.cells,
      firstError: v.firstError, result, mock: r.mock, confidence: r.confidence,
      sheetMoves: moves, uncertainMoves: uncertain, sheetMeta: meta,
    });
    router.replace('/confirm-sheet');
  } else {
    const r = await recognizePosition(uri, onStage, imageBase64);
    if (!r.mock) await recordScan();
    setScan({
      mode: 'position', imageUri: uri, fen: r.fen, confidence: r.confidence,
      mock: r.mock, uncertainSquares: r.uncertainSquares, orientation: r.orientation,
    });
    router.replace('/confirm-position');
  }
}
