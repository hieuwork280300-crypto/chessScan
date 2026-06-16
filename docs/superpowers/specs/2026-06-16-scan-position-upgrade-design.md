# Scan Position Upgrade — Design Spec

- **Date:** 2026-06-16
- **Status:** Approved (design); pending implementation plan
- **Owner decision:** speed-first + free accuracy fixes; **no extra Gemini API cost**

## Goal

Cut the perceived *capture → result* time (currently "ten-something seconds") and fix the known
accuracy bugs in position scan, **without increasing per-scan API cost** and **without** building an
eval set. Residual model errors continue to be caught by the existing Confirm screen (tap-to-move,
Flip, Mirror, suspect squares).

## Constraints (owner choices)

- **No extra API cost.** No always-on multi-read, no resolution bump, no Pro escalation.
- **No measurement gate.** Changes must be sound on principle (we are not building an eval set first).
- **Speed wins** when speed and accuracy conflict.
- Free accuracy fixes (prompt, orientation) are in; paid accuracy levers are out.

## Background — current pipeline + verified bugs

Pipeline: capture/pick → crop+quad → WebView de-warp → Gemini (`gemini-3-flash-preview`) → ensemble
(tier-1, conditional tier-2 escalation, per-square consensus) → `/confirm-position` → `/review` engine.

Two real logic issues were verified against the code (workflow `wf_c6737060-40c`, 2026-06-16):

1. **Sequential escalation = the latency culprit.** `recognition.ts` runs tier-1 (`await`), then if
   `t1Weak` runs a 2nd read (`await Promise.allSettled`) **strictly after** tier-1 → a "weak" board =
   two back-to-back ~6s Flash calls = ~12-16s. `t1Weak` triggers on wrong king count, `>32` pieces,
   **or `confidence < 0.72`** — and the model's self-confidence at temperature 0 is an unreliable
   signal.
2. **Over-rotation (already fixed, A4).** The old `looksFlipped` auto-rotated 180° purely from king
   ranks (`wkRank>=7 && bkRank in 1..2`), which corrupts a *correct* board where White's king has
   legitimately advanced (attack/endgame). Fixed by keying rotation off the model's `orientation`
   field instead of piece positions.

Also confirmed: ensemble re-reads the **same** warped image, so it cannot fix *systematic* Q/B/P
misreads (glare eats a queen's coronet; perspective makes a far bishop look like a pawn) — those need
a *decorrelated* input (multi-crop / different model), which is **out of scope** (costs money/time).
The double-JPEG-re-encode the prior analysis worried about is **already removed** (`preEncoded` path).

## Design

### 1. Narrow the escalation trigger — `src/lib/recognition.ts`
Remove `t1Conf < 0.72` from `t1Weak`. Escalate **only on a structural break**: wrong king count
(`whiteKings !== 1 || blackKings !== 1`) or `pieceCount > 32`.
- **Effect:** any structurally-valid read returns after **one** call (~6s) — no sequential 2nd call;
  per-scan cost drops on those boards too.
- **Kept:** genuinely broken reads still get a 2nd read (and still surface amber suspect squares).
- **Caveat (honest):** the latency win scales with how often `conf<0.72` was the *sole* trigger; a
  board that misreads structurally still escalates (~12s) — which is correct. The change is sound
  regardless (it drops an unreliable trigger), so we do not block on measuring it.
- **Cost:** free (reduces calls).

### 2. Sharpen the recognition prompt — `POSITION_PROMPT` in `src/lib/recognition.ts`
The prompt already leads with absolute top-shape cues ("by SILHOUETTE, not by size") for all pieces.
The one fragile line is the relative-height rule. Changes:
- Soften "a pawn MUST be the smallest on its file" → "prefer the top SHAPE; do **not** use height to
  tell a pawn from a bishop (both have rounded tops); a far piece is foreshortened, so a
  shorter-looking piece is not necessarily a pawn."
- Add: "glare on a light piece sitting on a light square can wash out its top detail — judge by the
  silhouette/outline and cast shadow before deciding it is a pawn or empty."
- **Cost:** free (same single call; a few extra prompt tokens, negligible).
- **Note:** keep height as a soft tiebreaker, not delete it (when glare erases the top, the model
  still needs a fallback). Avoid over-specific cues like "spiky coronet" that assume Staunton sets.

### 3. Orientation — DONE (A4), keep
`confirm-position.tsx` auto-rotates only when `getScan()?.orientation === 'black-bottom'` (the model's
read of which colour faced the camera), never from piece positions. No silent over-rotation; the
existing orientation hint banner + Flip/Mirror handle the rest. Free.

### 4. Make engine analysis FEEL fast — `src/lib/engine/EngineProvider.tsx` + `src/app/review.tsx`
Keep depth 13 / multipv 3, but surface the best move + eval at a shallow depth as soon as it is
available and refine it as depth climbs, instead of showing nothing until the final result (~10s on a
fresh-scanned FEN that misses the Lichess cache and falls to Stockfish WASM).
- **Effect:** a usable result appears in ~1-2s; the deep result replaces it silently.
- **Scope:** the larger piece — `EngineProvider` must emit intermediate `info depth … pv …` results
  (a progress callback / partial state), and `/review` must render the progressive line + a
  "deepening…" affordance. Engine is already root-mounted (warm), so this is purely surfacing partial
  results, not a cold-start fix.
- **Cost:** free (no extra engine work; same depth).

### 5. Cleanup
Remove the `// TEMP DIAG` `[SCAN-DIAG]` logs added to `recognition.ts` for the (now-decided)
escalation question.

## Out of scope (explicitly deferred)
- **Multi-crop / decorrelated vote, 2048 resolution, Pro escalation** — the only real fixes for
  systematic Q/B/P errors, but each adds per-scan money and/or latency. Excluded per owner choice.
- **Eval set / measurement** — declined. Consequence: we cannot quantify accuracy deltas; changes are
  chosen to be safe-by-principle, and residual errors fall to the Confirm screen.
- **CLAHE / contrast (C/HI) retuning** — unverifiable without the eval set and risks the dim-board
  benefit the curve was added for; not touched.

## Success criteria
- Typical scan (structurally-valid read): recognition ≈ one Flash call (~6-8s), no sequential 2nd call.
- `/review` shows a move/eval within ~1-2s of arriving, not a ~10s blank.
- No new API cost; #1 reduces it.
- Boards photographed from Black's side still auto-orient (model `orientation`); legitimately-advanced
  king positions are NOT rotated.
- `npx tsc --noEmit` clean; existing flows (sheet, live, screenshot path) unaffected.

## Sequencing
1. Phase 1 (small, safe): #1 narrow escalation, #2 prompt sharpen, #5 remove diag logs. (#3 already done.)
2. Phase 2 (larger): #4 progressive engine display.

## Risks
- #1: latency benefit is conditional (see caveat); zero accuracy risk (drops an unreliable trigger).
- #2: prompt wording can regress without measurement — mitigated by keeping height as a soft tiebreaker
  and not over-specifying piece cues.
- #4: progressive engine display touches the engine result contract + a screen; must not break the
  final-depth result or the Lichess fast-path. The biggest implementation surface — phase it last.
