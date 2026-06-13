// Shared scan pipeline: image uri → recognize → store → route to the right confirm screen.
// Used by both the camera screen (capture/scanner) and the gallery crop screen so the
// recognition + navigation logic lives in one place. Throws on recognition failure; callers
// wrap in try/catch to surface a user-facing error.

import { router } from 'expo-router';
import { recognizePosition, recognizeScoreSheet, type ScanStage } from '@/lib/recognition';
import { validateSheet } from '@/lib/validation';
import { setScan } from '@/lib/scanStore';

export async function processScan(uri: string | undefined, isSheet: boolean, onStage?: (s: ScanStage) => void): Promise<void> {
  if (isSheet) {
    const r = await recognizeScoreSheet(uri, onStage);
    const v = validateSheet(r.moves, r.uncertain, r.result);
    setScan({
      mode: 'sheet', imageUri: uri, plies: v.plies, cells: v.cells,
      firstError: v.firstError, result: r.result, mock: r.mock, confidence: r.confidence,
      sheetMoves: r.moves, uncertainMoves: r.uncertain,
    });
    router.replace('/confirm-sheet');
  } else {
    const r = await recognizePosition(uri, onStage);
    setScan({
      mode: 'position', imageUri: uri, fen: r.fen, confidence: r.confidence,
      mock: r.mock, uncertainSquares: r.uncertainSquares, orientation: r.orientation,
    });
    router.replace('/confirm-position');
  }
}
