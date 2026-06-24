# Position-Scan Eval Perspective — Design Spec

- **Date:** 2026-06-24
- **Status:** Approved (design); pending implementation plan
- **Owner decision:** eval shown from the **side-to-move (player) perspective** everywhere in Position scan; implement via a **shared helper** (Option A)
- **Scope:** small UI-consistency fix, Position-scan branch of `app/review.tsx` only

## Problem

On the Position-scan review screen the eval display **mixes two reference frames**, so a winning
position can read as a loss:

- Eval bar — flipped to the side-to-move (`flip={baseTurn === 'b'}`, `review.tsx:573`). ✔ player frame
- Verdict "You're winning" — computed from the side-to-move (`winPct`, `review.tsx:479`). ✔ player frame
- **Best-move number** (e.g. `−6.2`, red) — raw White-perspective cp (`review.tsx:586`). ✗ White frame
- **Multi-PV rows** (`−6.2 / −4.7 / −2.0`) — raw White-perspective cp (`PVRow`, `review.tsx:66,73-74`). ✗ White frame

Observed: Black to move and winning → eval bar + verdict say "winning", but the number shows `−6.2`
in red (looks like losing). The `−6.2` is the **correct chess convention** (engine eval is always
from White's side; negative = Black better) — it is **not** an engine bug. The bug is that the
numbers don't speak the same frame as the rest of the screen.

The score-sheet flow already negates by mover (`SheetGradePanel`, `review.tsx:150-152`), so the
codebase is already half-committed to the player frame; only Position scan is inconsistent.

## Decision

In **Position scan**, show all eval numbers and their colors from the **side-to-move (player)
perspective**: a position good for the player is **positive and green** everywhere — eval bar,
verdict, best-move number, and PV rows all agree.

Not chosen: keeping White-perspective numbers everywhere. Rejected because Position scan answers
"what is **my** best move?" — the player *is* the side to move, and the eval bar + verdict are
already in the player frame.

## The rule (one line)

Engine `cp` is always White-perspective. For display:
`cpView = mover === 'b' ? -cp : cp`, then render `fmtCp(cpView)` with color `cpView >= 0 ? sage : neg`.
For Position scan, `mover` is the side to move of the scanned FEN (`posTurn` in `review.tsx:478`).

`fmtCp` is sign-symmetric, so negation is safe (incl. mate, encoded ±10000 → "+100.0"/"−100.0").
`0.0` has no sign and is unaffected.

## Implementation (Option A — shared helper)

1. **Add helper** to `lib/board.ts`, next to `fmtCp`:
   ```ts
   // Engine cp is always White-perspective; flip it to the moving side's point of view so a
   // winning position reads positive/green regardless of who is to move.
   export function evalForMover(cp: number, mover: 'w' | 'b'): number {
     return mover === 'b' ? -cp : cp;
   }
   ```

2. **Best-move callout** (`review.tsx:586-588`): compute `const bestCpView = evalForMover(bestCp, posTurn);`
   and use it for both `fmtCp(...)` and the `>= 0 ? sage : neg` color.

3. **`PVRow`** (`review.tsx:61-89`): add prop `mover: 'w' | 'b'`. Inside, derive
   `const cp = evalForMover(line.evalCp, mover);` and use `cp` for `fmtCp` (line 74) **and** the
   `evalPos` color (line 66). Pass `mover={posTurn}` at the call site (`review.tsx:727`).

4. **Refactor for consistency:** replace the inline `moverColor === 'b' ? -l.evalCp : l.evalCp`
   in `SheetGradePanel` (`review.tsx:152`) with `evalForMover(l.evalCp, moverColor)` so the convention
   lives in exactly one place.

## Explicitly out of scope (no change)

- **Move strip** (chip `1… Bxf6`) — owner chose to keep as-is; chips show SAN only, no eval/color.
- **Eval bar** — already correct (White cp + `flip`).
- **Verdict** — already player-frame.
- **Mate number formatting** ("+100.0") — pre-existing; negation handles the sign correctly.

## Acceptance criteria

- Scan a **Black-to-move winning** position: best-move number is **positive + green**, PV rows are
  positive + green, and they agree with the eval bar and "You're winning". (The screenshot case
  `Bxf6` flips from `−6.2` red to `+6.2` green.)
- Scan a **White-to-move winning** position: numbers stay positive + green (unchanged).
- A position where the player is **losing**: numbers are negative + red, verdict says losing — all frames agree.
- Score-sheet flow is visually unchanged (refactor is behaviour-preserving).
- `npx tsc --noEmit` passes (strict, zero errors).
