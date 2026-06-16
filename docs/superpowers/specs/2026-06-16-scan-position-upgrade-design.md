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
a **decorrelated** input. Note the distinction (this was mis-bucketed in review): a second *read* is a
second sequential API call (latency + ~3× cost); but a second *view in the same call* (de-warped board
+ the original perspective crop, both as image parts of one request) is decorrelated input at **one
call** for ~+0.075¢. So systematic Q/B/P is **fixable within budget** (<0.1¢) — see Deferred → D1 —
and is **consciously deferred for v1**, not technically impossible. The double-JPEG-re-encode the prior
analysis worried about is **already removed** (`preEncoded` path).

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
- **Coupling to watch (raised in review):** `uncertainSquares` (the amber suspect-square hints on
  Confirm) are only produced when ≥2 reads disagree (`differingSquares`). Returning more boards after
  one read means **more boards show no amber hints** — eroding the very Confirm-screen guidance this
  spec leans on. Free mitigation *option* (not a guaranteed win — "suspect" is hard to define from a
  single read): derive a light suspect set from chess heuristics on the single read (e.g. a piece on
  an implausible square given pawn structure) rather than only from cross-read disagreement.
  `positionIssues` already flags structural illegality, so the incremental value here is modest.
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
Keep depth 13 / multipv 3, but show progress immediately instead of a ~10s blank (fresh-scanned FEN
misses the Lichess cache → Stockfish WASM).
- **CRITICAL refinement (raised in review):** shallow-depth output is not just imprecise, it can be
  *wrong* — Stockfish at depth 5 may recommend a move that depth 13 refutes (even a losing move). For
  an *analysis* tool, showing a confident best-move arrow that then flips is worse than a blank (a
  serious user trusts/screenshots the first move). So **separate "feels fast" from "commits a move":**
  - Show the **eval bar + a "thinking… depth N" indicator immediately** (safe, low-actionability).
  - **Do NOT show the best-move arrow / recommended line until a minimum depth (~8-10)**; only commit
    the recommendation once it has stabilized to that depth, then keep refining to 13.
- **Effect:** a sense of progress in ~1s; a *trustworthy* move appears once it is sound, not at depth 4.
- **Scope:** the larger piece — `EngineProvider` emits intermediate `info depth … pv …` (progress
  callback / partial state); `/review` renders eval-bar progress early and gates the move display on
  the min depth. Engine is already root-mounted (warm), so this surfaces partial results, not a
  cold-start fix.
- **Cost:** free (no extra engine work; same depth).

### 5. Cleanup
Remove the `// TEMP DIAG` `[SCAN-DIAG]` logs added to `recognition.ts` for the (now-decided)
escalation question.

### 6. Capture-time glare hint — camera/crop UI (added in review)
A short hint on the capture/crop screen ("avoid direct reflections; shoot at a slight angle"). It
attacks the *source* of half the Q/B/P problem (specular glare on glossy pieces) at zero risk.
- **Cost:** free, and — unlike the prompt change (#2) — it **cannot regress the model** (it is UI
  copy, not model input). Safest accuracy lever available.

### 7. Close the `fallbackRectCrop` blur-gate bypass — `src/app/crop.tsx` (added in review)
When the WebView warp throws, the code falls back to a plain rectangular crop with
`sharpness = Infinity`, which **skips the blur gate** — a skewed, un-de-warped, possibly-blurry image
goes to Gemini unchecked. Known accuracy gap.
- **Scope note:** not a one-liner — the fallback uses `ImageManipulator.crop`, which does not compute a
  variance-of-Laplacian, so gating it needs a sharpness measure on the fallback (or at least a softer
  warn). Low frequency (only when warp fails), so lower priority than #1/#2 but a genuine free fix.

## Deferred — conscious tradeoffs (NOT "impossible")

### D1. Dual-image single-call decorrelated read — the in-budget Q/B/P fix
Send **two image parts in one Gemini call**: the de-warped board + the original perspective crop. The
two views carry *decorrelated* optical error (glare/foreshortening differ), so the model can resolve a
systematic misread one view hides — the thing same-image re-reads (the current ensemble) provably
cannot do.
- **Cost:** ~+0.075¢/scan (one extra ~1500-token image) + ~1-2s (2nd encode + fatter upload). **One
  call, not sequential** — far cheaper than the ~6s/3× of a second read.
- **Why deferred, honestly:** (a) it does add a little money + latency, conflicting with the strict
  "no extra cost" rule; (b) its benefit is **unverified** — without an eval set we cannot confirm the
  model reconciles two views rather than getting confused. So it is a **conscious deferral**, the
  strongest candidate for the first post-v1 accuracy bump — *not* a technical impossibility. (This
  correction matters: §Background no longer claims systematic Q/B/P is unfixable.)

## Out of scope (explicitly deferred)
- **Multi-*read* vote, 2048 resolution, Pro escalation** — second *sequential* calls and bigger
  uploads; add real per-scan money and latency. Excluded per owner choice. (Distinct from the
  dual-image *single-call* option above, which is much cheaper.)
- **Eval set / measurement** — declined. Consequence: we cannot quantify accuracy deltas; changes are
  chosen to be safe-by-principle, and residual errors fall to the Confirm screen.
- **CLAHE / contrast (C/HI) retuning** — unverifiable without the eval set and risks the dim-board
  benefit the curve was added for; not touched. (The glare *hint* #6 is the safe alternative.)

## Success criteria
- Typical scan (structurally-valid read): recognition ≈ one Flash call (~6-8s), no sequential 2nd call.
- `/review` shows a move/eval within ~1-2s of arriving, not a ~10s blank.
- No new API cost; #1 reduces it.
- Boards photographed from Black's side still auto-orient (model `orientation`); legitimately-advanced
  king positions are NOT rotated.
- `npx tsc --noEmit` clean; existing flows (sheet, live, screenshot path) unaffected.

## Sequencing
1. Phase 1 (small, safe, mostly free): #1 narrow escalation, #2 prompt sharpen, #6 glare hint,
   #5 remove diag logs. (#3 orientation already done.)
2. Phase 2: #4 progressive engine (gated move display) + #7 fallback blur gate.
- **Sequencing tradeoff (raised in review):** #4 is the single biggest *perceived*-time win (~10s
  blank → ~1s progress), yet it is last because it has the largest surface/risk, while #1's win is only
  *conditional*. If perceived speed is the main business driver, consider promoting #4 (accepting its
  higher risk) rather than leading with the conditional #1.
- **Post-v1:** dual-image single-call (Deferred → D1) is the first accuracy bump to revisit.

## Risks
- #1: latency benefit is conditional (see caveat); zero accuracy risk (drops an unreliable trigger).
- #2: prompt wording can regress without measurement — mitigated by keeping height as a soft tiebreaker
  and not over-specifying piece cues.
- #4: progressive engine display touches the engine result contract + a screen; must not break the
  final-depth result or the Lichess fast-path. The biggest implementation surface — phase it last.
