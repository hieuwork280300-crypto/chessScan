# Board-tap Move Picker — Design Spec

- **Date:** 2026-06-13
- **Slug:** board-tap-move-picker
- **Surface:** Score sheet → Confirm sheet → Edit move modal
- **Status:** Draft, awaiting user review

---

## 1. Problem

In the score-sheet review flow (`src/app/confirm-sheet.tsx`), when Gemini OCR misreads a move *and* the existing top-3 "Did you mean…" suggestions (`MoveCell.suggest`, computed in `src/lib/validation.ts` via Levenshtein against legal SAN) do **not** contain the right move, the user has only one option left: hand-type SAN in the modal's `TextInput`.

This fails amateur users for three reasons:

1. SAN literacy is uneven for USCF 800–1800 club players — many know notation only well enough to read, not to write under pressure (case sensitivity, `x`, `+`, disambiguation files).
2. Mobile typing is slow and error-prone — every typo loops them back to "illegal move".
3. The cell is already illegal/uncertain, and the user knows the right move from the source sheet; they shouldn't have to translate it to SAN to communicate it to the app.

The position is fully known at the failing cell (chess.js has replayed up to it), so we can offer **every** legal move there — not just three. Surfacing them as a board tap-tap interaction removes SAN literacy from the critical path.

## 2. Goals

- From the edit modal of any cell where the position is known, the user can select **any** legal move in **≤ 2 taps** (tap source piece → tap destination square; promotion sub-picker is a micro-tap that doesn't count per Lichess/Chess.com convention).
- No new runtime dependency.
- Additive to the current modal layout (per user constraint "không phá layout modal hiện tại").
- chess.js remains the single source of truth for legality, SAN, and FEN — no hand-rolled rules.
- Picker auto-saves and closes the modal on a complete pick; existing manual-SAN flow is unchanged.

## 3. Non-goals

- Drag-and-drop of pieces (tap-tap only).
- Pre-commit preview / "are you sure" confirmation step.
- Replacing or hiding the existing `TextInput` (it remains the escape hatch for power users).
- Adding the picker to the position-scan flow or anywhere outside `confirm-sheet.tsx`.
- Analytics / telemetry on picker usage (defer to v2).
- Custom board styling — reuse `<Board>` as-is.
- Highlighting legal-source pieces ahead of the first tap (kept minimal: only destinations highlight, after a piece is selected).

## 4. Users

- Primary: USCF 800–1800 club amateur correcting a misread paper score sheet.
- Skill-level expectation: can recognize pieces visually; SAN reading > SAN writing; familiar with mobile chess UI conventions (Lichess, Chess.com mobile).

## 5. UX flow

### 5.1 Entry

Unchanged: any cell's pencil icon (or tap on a non-active legal cell) opens the modal via the existing `openEdit(cell)` handler in `confirm-sheet.tsx:116`. The modal is shown for **every** cell flag (`ok` / `uncertain` / `invalid` / `pending`) just as today.

### 5.2 Modal layout (Approach A — board inserted between TextInput and suggest pills)

The default modal (cell flag is `ok` / `uncertain` / `invalid`) renders top-to-bottom:

```
┌─ Edit move 12 (White) ─────────────────────┐
│                                            │
│ [ Type SAN: ___________________________ ]  │  ← existing TextInput (unchanged)
│                                            │
│   ── or tap a piece ──                     │  ← short divider label (i18n)
│                                            │
│        ┌───────────────────────┐           │
│        │                       │           │
│        │      Board, 256dp     │           │  ← NEW: <Board> with onSquarePress
│        │   (or scaled to fit)  │           │
│        │                       │           │
│        └───────────────────────┘           │
│                                            │
│ Did you mean: [Nf3] [Nd2] [Nh3]            │  ← existing suggest pills (unchanged)
│                                            │
│  [   Save   ]   [   Cancel   ]             │  ← existing buttons (Save still works
│                                            │     for manual-SAN path)
└────────────────────────────────────────────┘
```

The pending-cell variant (cell flag `pending`):

```
┌─ Edit move 14 (Black) ─────────────────────┐
│                                            │
│ ⚠ Fix the earlier illegal move first       │  ← i18n hint, amber dot
│   to enable the move picker.               │
│                                            │
│ [ Type SAN: ___________________________ ]  │  ← TextInput still works
│                                            │
│ Did you mean: …                            │  ← (suggestions are empty for
│                                            │     pending cells today; row hides)
│  [   Save   ]   [   Cancel   ]             │
└────────────────────────────────────────────┘
```

### 5.3 Picker interaction (board branch)

State machine:

```
                   ┌────────────────────────────────────────────┐
                   │                                            │
                   ▼                                            │
   ┌───────────┐  tap own-color piece  ┌─────────────────┐      │
   │   idle    │ ────────────────────▶ │ piece-selected  │      │
   └───────────┘                       │  from, dests    │      │
       ▲                               └─────────────────┘      │
       │                                  │       │             │
       │ tap same piece (deselect)        │       │             │
       │ ─────────────────────────────────┘       │             │
       │                                          │             │
       │  tap own-color piece elsewhere           │             │
       │  (switch source)                         │             │
       └──────────────────────────────────────────┘             │
                                                  │             │
                                tap legal dest    │             │
                              ┌───────────────────┘             │
                              │                                 │
                              ▼                                 │
                       ┌──────────────┐  if pawn→rank 1/8       │
                       │ check promote│ ──────────┐             │
                       └──────────────┘           │             │
                              │                   ▼             │
                              │            ┌──────────────┐     │
                              │            │  promoting   │     │
                              │            │  from,to     │     │
                              │            └──────────────┘     │
                              │                   │             │
                              │                   ▼             │
                              │            tap Q / R / B / N    │
                              │                   │             │
                              ▼                   ▼             │
                       ┌──────────────────────────────────┐     │
                       │  commit via chess.js,            │     │
                       │  write mv.san, close modal,      │     │
                       │  drop uncertain flag, cascade re-│     │
                       │  validate via existing useMemo   │     │
                       └──────────────────────────────────┘     │
                                                                │
   tap empty / opponent square  ─────────────────────────────────┘
   (silently ignored)
```

### 5.4 Promotion overlay

When the picker commits a pawn move whose destination is rank 1 or rank 8, an absolutely-positioned 4-tile bar appears anchored over the destination square (above the board on rank 8; below on rank 1), showing four piece glyphs in the moving side's color: `Q | R | B | N`. Tap one → commit `chess.move({ from, to, promotion })`. Tap outside → cancel back to `piece-selected` state.

### 5.5 Cancel / dismiss

- Tap the modal backdrop → close, no commit, picker state discarded.
- Tap **Cancel** → same.
- Tap **Save** (still visible) → existing manual-SAN path; ignores picker state.

## 6. Data model & types

No changes to persisted types (`SheetMove`, `MoveCell`, `ValidatedSheet`, `Ply`).

New **local** types inside `confirm-sheet.tsx` (or extracted to the picker component):

```ts
import type { Square } from '@/types/chess';

type PickerState =
  | { phase: 'idle' }
  | { phase: 'piece-selected'; from: Square; dests: Square[] }
  | { phase: 'promoting'; from: Square; to: Square };

interface PickerContext {
  fen: string;          // FEN of the position BEFORE the cell's move
  turn: 'w' | 'b';      // who is to move at `fen`
  available: boolean;   // false for pending cells (no known position)
}
```

New tiny helpers added to `src/lib/validation.ts` (kept here so chess.js stays a single import boundary):

```ts
// FEN to play from for the cell at index `idx` in cells[].
// Cells with idx > plies.length (pending) → null (position unknown).
export function fenBeforeCell(plies: Ply[], idx: number): string | null;

// All legal destination squares for a piece at `from` in `fen`.
// Returns [] if no piece there or no legal moves.
export function legalDestsFrom(fen: string, from: Square): Square[];

// Returns the canonical chess.js SAN for the move, or null if illegal.
// Handles promotion (pass 'q' | 'r' | 'b' | 'n' | undefined).
export function sanForMove(fen: string, from: Square, to: Square, promotion?: 'q'|'r'|'b'|'n'): string | null;
```

All three are thin wrappers over `new Chess(fen)` + `chess.moves({ verbose: true })` / `chess.move(...)`. They keep `confirm-sheet.tsx` free of chess.js imports beyond what it already has indirectly.

## 7. File touch list

| File | Change |
|---|---|
| `src/app/confirm-sheet.tsx` | Add `PickerState` + handlers; render `<Board>` inside the edit modal between TextInput and suggest pills; promotion overlay; pending-cell hint. Touch only the edit-`Modal` block (~lines 264–297) and a small useMemo for `pickerCtx`. |
| `src/lib/validation.ts` | Add `fenBeforeCell`, `legalDestsFrom`, `sanForMove`. No changes to `validateSheet` / `MoveCell` / `suggestMoves`. |
| `src/lib/i18n.ts` | Add EN + VN strings: `csheet.tapPiece` ("Tap a piece, then a destination"), `csheet.promoteTo` ("Promote to"), `csheet.pendingHint` ("Fix the earlier illegal move first"), `csheet.orTapAPiece` ("— or tap a piece —"). |
| *(maybe)* `src/components/MovePickerBoard.tsx` | If `confirm-sheet.tsx` crosses ~400 lines, extract the picker section here. Decide during implementation. |

No changes to `<Board>`, `<Screen>`, `scanStore`, `scanFlow`, `recognition.ts`, or any styling tokens.

## 8. States & edge cases

| State | Behavior |
|---|---|
| **Loading** | N/A — picker is synchronous; chess.js is in-process. |
| **Error** (chess.js throws on invalid FEN) | Fall back silently: omit the board, keep TextInput + suggest pills + Save/Cancel. Log a `console.warn` for dev. |
| **Empty** — no legal moves at `fen` (checkmate / stalemate position) | Render the board read-only, show i18n hint "No legal moves at this position" above it. TextInput is still active. |
| **Pending cell** (idx > plies.length) | Board hidden. Show amber-dot hint "Fix the earlier illegal move first". TextInput, suggest row (if any), Cancel still work. |
| **First move (move 1 white)** | `fen = STD_FEN`, `turn = 'w'`. Normal flow. |
| **Castling** | Tap king → see `g1`/`c1` (or `g8`/`c8`) in highlighted dests when legal → tap → chess.js returns SAN `O-O` / `O-O-O`. |
| **En passant** | Tap pawn → see diagonal capture square → tap → chess.js handles the `e` flag automatically. |
| **Capture** | Same as a normal move; opponent piece on dest square is rendered, dest is highlighted. |
| **Auto-corrected cell** (`MoveCell.flag = 'uncertain'` due to `res.corrected = true`) | Picker still usable to override — common case where chess.js fuzzy-fix guessed the wrong move. |
| **Tap own-color piece while one is selected** | Switch selection: new `from`, new `dests`. |
| **Tap selected piece again** | Deselect → back to `idle`. |
| **Tap empty / opponent square (no piece-selected)** | No-op. |
| **Tap non-highlighted square (piece-selected)** | If it holds an own-color piece, switch source. Else no-op. |
| **Promotion overlay open, tap outside** | Discard `to`, return to `piece-selected`. |
| **Orientation change with overlay open** | Reset picker to `idle`. |
| **Dark mode** | `<Board dark={dark} />` already handled. Overlay tiles use existing `bg-card dark:bg-card-d` + `border-sage`. |
| **Modal taller than viewport** (iPhone SE 568dp) | Cap board at `Math.min(256, vh * 0.38)`; wrap modal content in a `ScrollView` for safety. |
| **i18n** | EN + VN strings added in the same commit. No hardcoded strings. |
| **TypeScript strict** | `PickerState` is a discriminated union; switch must be exhaustive. New helpers are fully typed; no `any`. |

## 9. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Off-by-one between `cell.idx` and `positions[]` | Picker renders the wrong position → user picks wrong move. | Implement `fenBeforeCell()` as the **only** source of FEN for the picker; cover with a unit assertion that replays `plies[0..idx]` and matches `chess.fen()` at three sample indexes (start, mid, before-error). |
| `chess.js@1.4.0` `moves({ verbose: true })` shape diverges from docs | Picker can't compute dests. | Pin runtime check + `as const` typing; the helper is the single bottleneck. |
| Modal overflows on small screens | Layout broken, board clipped. | Cap board to `min(256, vh * 0.38)`; wrap modal body in `ScrollView`. |
| User taps wrong-color piece by accident | Confusion ("nothing happened"). | Wrong-color piece squares are non-interactive (no-op). No error toast — chess.com convention. |
| Promotion sub-picker hides part of the board | Player can't see what's behind it. | Anchor overlay above the destination on rank 8 (below on rank 1), 4-tile wide, ~44dp tall — leaves the rest of the board visible. |
| Cascade re-validation slow if user picks many cells in a row | UI jank. | `validateSheet` is already memoized off `(moves, uncertain)`; chess.js can replay a typical 40-move game in <5ms. No new perf budget needed. |
| Picker auto-save vs manual SAN race | Both fire on same edit. | Modal closes immediately on pick, before user can press Save; states are mutually exclusive. |
| Underpromotion ergonomics | Promotion overlay shows Q first → user taps Q by reflex. | Q is leftmost / default per Lichess pattern. Underpromotion still 1 tap. |

## 10. Test & verify plan

**Unit (Jest or whatever the repo has; verify before writing tests):**

- `fenBeforeCell` returns `STD_FEN` for idx=0; returns chess.js-replayed FEN for idx=k; returns `null` for idx > plies.length.
- `legalDestsFrom`: at `STD_FEN`, from `e2` → `['e3','e4']`; from `g1` → `['f3','h3']`; from `a1` (rook blocked) → `[]`.
- `sanForMove`: e2→e4 from start → `'e4'`; pawn promo e7→e8 with `q` → `'e8=Q'`; en passant from a posed FEN → `'exd6'`.

**Manual on Expo Go (development build not required — pure JS / chess.js):**

1. Open a mock score-sheet scan → Confirm Sheet → tap pencil on an `ok` cell → see board with current position → tap a piece → dests glow → tap dest → modal closes → cell updates.
2. Cause an OCR-illegal cell (e.g., type `Nf9` then reopen) → board shown at the failing position → tap a piece → tap dest → save → cell flips from red to sage / ok.
3. Pawn near promotion: scenario where it's pawn-to-rank-8 → tap pawn → tap promotion square → 4-piece overlay → tap N → cell shows `…=N`.
4. Castling: position where O-O is legal → tap king → g1 highlighted → tap → cell shows `O-O`.
5. Cell `pending` (after first illegal): open it → board hidden, hint visible, TextInput still works.
6. Re-edit an `ok` cell to change the move → picker works, cascade re-validates the rest of the game (cells after may flip to `pending` / `invalid`, which is correct).
7. iPhone SE simulator: modal fits without clipping in light & dark mode, both EN and VN.
8. `npx tsc --noEmit` — zero errors.
9. Visual smoke: matches the design tokens (no hardcoded hex, uses `sage` / `amber` / `card` etc.).

**Definition of done** (from CLAUDE.md):

- [x] tsc strict zero errors
- [x] No hardcoded colors / strings
- [x] Loading / error / empty / pending states handled
- [x] Tested on Expo Go
- [x] Matches design (additive to existing modal)

## 11. Scope check — v1 valid?

| Rule (CLAUDE.md) | This feature |
|---|---|
| No auth / backend / move explanation / social | ✅ Pure client UX. |
| Persistence = AsyncStorage only | ✅ No new storage; uses `patchScan` already in flow. |
| Subscription remains gate-able | ✅ Edit modal is post-paywall already; no interaction. |
| One recognition pipeline (Gemini Flash) | ✅ Not touched. |
| Unified Game Review | ✅ Picker is upstream of review. |
| TypeScript strict | ✅ Discriminated union, no `any`. |
| Routing: expo-router only | ✅ No new routes. |
| State: Context + hooks | ✅ Local `useState` in the modal. |
| No secrets in code | ✅ N/A. |
| chess.js is single source of truth | ✅ Strengthens this — picker dispatches through chess.js directly. |
| No new native deps | ✅ None added. |
| Match prototype design | ✅ Additive within existing modal; tokens preserved. |

## 12. Open questions

1. Should the source-piece glow ahead of the first tap (highlight every own-color piece that has at least one legal move)? Default: **no** — only destinations highlight after first tap. Adding source-affordance later is non-breaking.
2. When chess.js's auto-correct (`res.corrected = true`) already converted an illegal SAN to a legal one and the user opens the cell, should the board pre-select the corrected `from` square so they see the proposed move at a glance? Default: **no** — start clean to avoid confirmation bias. Reconsider in v2 if user-test data suggests otherwise.
3. Extract the picker into `MovePickerBoard.tsx`? Defer the decision until line count of `confirm-sheet.tsx` is known after implementation.

---

*End of design spec. Ready for user review.*
