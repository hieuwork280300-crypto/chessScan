// Lightweight in-memory store for the current scan, passed across the capture → confirm →
// review screens (navigation is immediate, so a module store is enough; no persistence).

import type { Ply, ReviewMode, Square } from '@/types/chess';
import type { MoveCell } from '@/lib/validation';
import type { SheetMove, SheetMeta } from '@/lib/recognition';

export interface ScanState {
  mode: ReviewMode;
  imageUri?: string;
  // position scan
  fen?: string;          // full FEN (placement + turn …)
  confidence?: number;
  mock?: boolean;
  uncertainSquares?: Square[]; // squares the recognition ensemble disagreed on
  orientation?: string;        // model's read of which side faced the camera

  // score-sheet scan
  plies?: Ply[];         // validated game moves
  cells?: MoveCell[];    // per-move flags for the confirm grid
  firstError?: number | null;
  result?: string;
  sheetMoves?: SheetMove[];    // raw recognized moves — editable + re-validatable in confirm-sheet
  uncertainMoves?: number[];   // OCR-flagged move numbers (amber)
  sheetMeta?: SheetMeta;       // header fields read off the sheet (players/date/event/round)

  // Set only when review is opened from a SAVED game (via games.openGame), NOT a fresh scan:
  //  • editId — the saved game's id, so re-saving UPDATES it instead of creating a duplicate.
  //  • saved  — its stored PGN metadata, so the Save dialog pre-fills (an edit preserves event/etc.).
  editId?: string;
  saved?: {
    title?: string; event?: string; site?: string; date?: string;
    round?: string; white?: string; black?: string; result?: string;
  };
}

let current: ScanState | null = null;

export function setScan(s: ScanState): void {
  current = s;
}
export function patchScan(p: Partial<ScanState>): void {
  current = { ...(current ?? { mode: 'position' }), ...p };
}
export function getScan(): ScanState | null {
  return current;
}
export function clearScan(): void {
  current = null;
}
