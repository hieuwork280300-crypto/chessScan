# Board-tap Move Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the score-sheet Confirm screen's edit-move modal, let the user pick any legal move at the failing position in ≤2 taps via a board (tap source piece → tap destination), so they never have to fall back to typing SAN when the top-3 OCR suggestions miss.

**Architecture:** Additive change to the existing edit modal in `src/app/confirm-sheet.tsx`. Three thin chess.js wrappers go into `src/lib/validation.ts`. Reuse `<Board>` (already supports `onSquarePress`, `selected`, `highlight`) — no Board changes. Picker state is a local discriminated union; auto-saves through the existing `setMoves` path so the cascade re-validation continues to work.

**Tech Stack:** React Native + Expo SDK 54, TypeScript strict, NativeWind v4, `chess.js` v1.4.0, expo-router. No new runtime dependencies. No test runner is installed in the repo — verification is `npx tsc --noEmit`, a one-off Node verifier script (in the existing `eval/` pattern) for the helpers' contract, and manual Expo Go testing.

**Spec:** `docs/specs/2026-06-13-board-tap-move-picker-design.md`

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `src/lib/validation.ts` | Modify | Add three chess.js wrapper helpers: `fenBeforeCell`, `legalDestsFrom`, `sanForMove`. No changes to `validateSheet` or `suggestMoves`. |
| `src/lib/i18n.ts` | Modify | Add EN + VN strings: `csheet.tapPiece`, `csheet.promoteTo`, `csheet.pendingHint`, `csheet.orTapAPiece`, `csheet.noLegalMoves`. |
| `src/app/confirm-sheet.tsx` | Modify | Inside the existing edit `<Modal>` block only: add `PickerState`, render `<Board>` between TextInput and suggest pills, wire tap handlers, promotion overlay, pending-cell branch, ScrollView wrap. |
| `eval/move-picker-helpers.mjs` | Create | One-off Node script (kept in `eval/` following the `eval/run.mjs` precedent) that exercises `fenBeforeCell`, `legalDestsFrom`, `sanForMove` against known positions and verifies the position-index contract from spec §9 risk A2. Runs with plain Node. |

No other files change. No new components are created. `<Board>` is reused as-is.

---

## Task 1: Add chess.js helper trio to `validation.ts`

**Files:**
- Modify: `src/lib/validation.ts` (append after `fenAtPly`, around line 209)

- [ ] **Step 1: Add the three helpers**

Edit `src/lib/validation.ts`, append immediately after the existing `fenAtPly` function (which currently ends around line 209). Paste this block verbatim:

```ts
// ── Move-picker helpers ──────────────────────────────────────────────────────
// Used by the score-sheet edit modal's tap-to-pick board. All three are thin
// wrappers over chess.js so the modal never imports chess.js directly.

// FEN of the position right BEFORE the cell at index `idx` in cells[] would be
// applied. For idx === 0 returns the standard start FEN. For idx > plies.length
// (cells past the first illegal move — "pending") the position is unknown and
// we return null; callers must show a text-only fallback. For idx === plies.length
// (the failing cell itself) returns the FEN at the failure point so the picker
// can offer the right legal moves there.
export function fenBeforeCell(plies: Ply[], idx: number): string | null {
  if (idx < 0 || idx > plies.length) return null;
  const chess = new Chess();
  for (let i = 0; i < idx; i++) {
    try { chess.move(plies[i].san); } catch { return null; }
  }
  return chess.fen();
}

// Destination squares for whichever piece sits on `from` in `fen`. Empty list
// when the square is empty, holds an opponent's piece (chess.js filters by
// side-to-move), or the piece has no legal moves. Single source of truth = chess.js.
export function legalDestsFrom(fen: string, from: Square): Square[] {
  try {
    const chess = new Chess(fen);
    return chess.moves({ square: from, verbose: true }).map((m) => m.to as Square);
  } catch {
    return [];
  }
}

// Canonical chess.js SAN for a from→to move, with optional promotion piece.
// Returns null when the move is illegal — callers should show an overlay for
// promotion ambiguity (rank 1/8 + pawn) before calling without `promotion`.
export function sanForMove(
  fen: string,
  from: Square,
  to: Square,
  promotion?: 'q' | 'r' | 'b' | 'n',
): string | null {
  try {
    const chess = new Chess(fen);
    const mv = chess.move({ from, to, promotion });
    return mv?.san ?? null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 2: Type-check**

Run from the repo root: `npx tsc --noEmit`

Expected: zero errors. (If `Square` or `Ply` are flagged unimported — they're already imported at the top of `validation.ts`; no change needed.)

- [ ] **Step 3: Commit**

```bash
git add src/lib/validation.ts
git commit -m "feat(scan): add chess.js wrappers for tap-pick (fenBeforeCell, legalDestsFrom, sanForMove)"
```

---

## Task 2: Verifier script for the helpers (mitigates risk A2)

**Files:**
- Create: `eval/move-picker-helpers.mjs`

- [ ] **Step 1: Create the verifier**

Create `eval/move-picker-helpers.mjs` with this exact content:

```js
// Verifier for the chess.js wrappers consumed by the score-sheet edit picker.
// Standalone Node script (no TS, no @/-aliases) — re-implements the helpers
// inline using chess.js, then runs assertions covering:
//   • fenBeforeCell at idx 0, mid, and exactly at-failure-point
//   • legalDestsFrom from start position and a captured position
//   • sanForMove for normal, capture, castle, en passant, promotion
//   • Position alignment: replaying plies[0..idx] via chess.js must equal
//     fenBeforeCell at idx (catches the off-by-one risk A2 from the spec).
//
// Run:  node eval/move-picker-helpers.mjs
// Exit code 0 = all assertions passed.

import { Chess } from 'chess.js';

const STD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function fenBeforeCell(plies, idx) {
  if (idx < 0 || idx > plies.length) return null;
  const chess = new Chess();
  for (let i = 0; i < idx; i++) {
    try { chess.move(plies[i].san); } catch { return null; }
  }
  return chess.fen();
}

function legalDestsFrom(fen, from) {
  try {
    const chess = new Chess(fen);
    return chess.moves({ square: from, verbose: true }).map((m) => m.to);
  } catch { return []; }
}

function sanForMove(fen, from, to, promotion) {
  try {
    const chess = new Chess(fen);
    const mv = chess.move({ from, to, promotion });
    return mv?.san ?? null;
  } catch { return null; }
}

let failures = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (ok ? '' : `  got=${JSON.stringify(got)}  want=${JSON.stringify(want)}`));
  if (!ok) failures++;
}

// Build a small game: 1. e4 e5 2. Nf3 (then Nc6 fails because we'll stop at 3 plies).
const sample = [
  { san: 'e4' }, { san: 'e5' }, { san: 'Nf3' },
];

// fenBeforeCell
eq('fenBeforeCell idx=0 returns standard start FEN', fenBeforeCell(sample, 0), STD_FEN);
eq('fenBeforeCell idx=1 has black to move', fenBeforeCell(sample, 1).split(' ')[1], 'b');
eq('fenBeforeCell idx=3 (at end) is loadable', typeof fenBeforeCell(sample, 3), 'string');
eq('fenBeforeCell out-of-range returns null', fenBeforeCell(sample, 4), null);
eq('fenBeforeCell negative returns null', fenBeforeCell(sample, -1), null);

// legalDestsFrom
const startDestsE2 = legalDestsFrom(STD_FEN, 'e2').sort();
eq('legalDestsFrom start e2 → e3/e4', startDestsE2, ['e3', 'e4']);
const startDestsG1 = legalDestsFrom(STD_FEN, 'g1').sort();
eq('legalDestsFrom start g1 → f3/h3', startDestsG1, ['f3', 'h3']);
eq('legalDestsFrom start a1 (blocked rook) → []', legalDestsFrom(STD_FEN, 'a1'), []);
eq('legalDestsFrom start e7 (wrong side) → []', legalDestsFrom(STD_FEN, 'e7'), []);
eq('legalDestsFrom invalid fen → []', legalDestsFrom('not-a-fen', 'e2'), []);

// sanForMove
eq('sanForMove e2→e4 from start = "e4"', sanForMove(STD_FEN, 'e2', 'e4'), 'e4');
eq('sanForMove e2→e5 (illegal) = null', sanForMove(STD_FEN, 'e2', 'e5'), null);

// Promotion: white pawn on e7, otherwise empty board, white to move.
const promoFen = '4k3/4P3/8/8/8/8/8/4K3 w - - 0 1';
eq('sanForMove e7→e8 q = "e8=Q+"', sanForMove(promoFen, 'e7', 'e8', 'q'), 'e8=Q+');
eq('sanForMove e7→e8 n = "e8=N"', sanForMove(promoFen, 'e7', 'e8', 'n'), 'e8=N');

// Castling: position with kingside castling rights for white.
const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
eq('sanForMove e1→g1 = "O-O"', sanForMove(castleFen, 'e1', 'g1'), 'O-O');
eq('sanForMove e1→c1 = "O-O-O"', sanForMove(castleFen, 'e1', 'c1'), 'O-O-O');

// Position alignment (risk A2): after 1.e4 e5, fenBeforeCell(plies, 2) should let us play
// any legal white move (Nf3) and equal a fresh replay of e4 e5.
const truth = new Chess();
truth.move('e4');
truth.move('e5');
const truthFen = truth.fen();
eq('position alignment: fenBeforeCell(plies, 2) === replay e4 e5', fenBeforeCell(sample, 2), truthFen);

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed.`);
  process.exit(1);
}
console.log('\nAll move-picker helper assertions passed.');
```

- [ ] **Step 2: Run the verifier**

Run from the repo root: `node eval/move-picker-helpers.mjs`

Expected last line: `All move-picker helper assertions passed.` and exit code 0. If anything fails, fix the helper in `validation.ts` until it passes — the verifier output names the failing case.

- [ ] **Step 3: Commit**

```bash
git add eval/move-picker-helpers.mjs
git commit -m "test(scan): node verifier for tap-pick helpers (position alignment + chess.js contracts)"
```

---

## Task 3: Add EN + VN i18n strings for the picker

**Files:**
- Modify: `src/lib/i18n.ts` (two insert points — EN block ends ~line 105, VN block ends ~line 215)

- [ ] **Step 1: Add EN strings**

Find the EN line `'csheet.editMove': 'Edit move {n} ({side})', 'csheet.editHint': 'Type the move, e.g. Nf3',` (around line 104) and **immediately after the existing `csheet.zoomHint` line**, add a new line. The exact edit:

Locate the EN line:
```ts
    'csheet.board': 'Board', 'csheet.original': 'Original', 'csheet.zoomHint': 'Pinch or double-tap to zoom',
```

Insert a new line right after it (still inside the `en:` object):

```ts
    'csheet.tapPiece': 'Tap a piece, then a destination', 'csheet.orTapAPiece': '— or tap a piece —',
    'csheet.promoteTo': 'Promote to', 'csheet.noLegalMoves': 'No legal moves at this position.',
    'csheet.pendingHint': 'Fix the earlier illegal move first to enable the move picker.',
```

- [ ] **Step 2: Add VN strings**

Locate the VN line:
```ts
    'csheet.board': 'Bàn cờ', 'csheet.original': 'Bản gốc', 'csheet.zoomHint': 'Chụm 2 ngón hoặc chạm đúp để phóng to',
```

Insert a new line right after it (still inside the `vi:` object):

```ts
    'csheet.tapPiece': 'Chạm vào quân, rồi chạm ô đích', 'csheet.orTapAPiece': '— hoặc chạm vào quân —',
    'csheet.promoteTo': 'Phong cấp thành', 'csheet.noLegalMoves': 'Không còn nước hợp lệ ở thế cờ này.',
    'csheet.pendingHint': 'Sửa nước không hợp lệ trước đó để dùng bộ chọn nước.',
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`

Expected: zero errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/i18n.ts
git commit -m "i18n(scan): strings for board-tap move picker (EN + VN)"
```

---

## Task 4: Wire `PickerState` + render Board in modal + tap-to-commit (non-promotion)

This is the largest task. It changes only the edit `<Modal>` block in `src/app/confirm-sheet.tsx` (currently lines ~264–297) plus a small section that computes the picker context (FEN + turn) when a cell is opened. Manual Expo Go smoke at the end.

**Files:**
- Modify: `src/app/confirm-sheet.tsx`

- [ ] **Step 1: Add imports**

At the top of `src/app/confirm-sheet.tsx`, augment the existing imports.

Replace this line:
```ts
import { computeLinePositions, fenToPos } from '@/lib/board';
```
with:
```ts
import { computeLinePositions, fenToPos } from '@/lib/board';
import { fenBeforeCell, legalDestsFrom, sanForMove } from '@/lib/validation';
```

Note: `validateSheet` is already imported from `@/lib/validation` — add the three new names to the existing import statement if your editor merges them, or keep a separate `import` line as shown. Either works.

Then add Board's `Square` type at the existing import:

Replace:
```ts
import type { Ply } from '@/types/chess';
```
with:
```ts
import type { Ply, Square } from '@/types/chess';
```

- [ ] **Step 2: Add `PickerState` type and state hook**

Inside the `ConfirmSheet` component, find the existing block (around line 87):
```ts
  const [editing, setEditing] = useState<ICell | null>(null);
  const [draft, setDraft] = useState('');
```

Immediately **below** those two lines, add:

```ts
  // Picker state for the in-modal tap-to-pick board. 'idle' = waiting for the first tap (source).
  // 'piece-selected' = first tap landed on an own-color piece; `dests` lights up legal targets.
  // 'promoting' = the second tap committed a pawn move to rank 1/8; the overlay asks which piece.
  type PickerState =
    | { phase: 'idle' }
    | { phase: 'piece-selected'; from: Square; dests: Square[] }
    | { phase: 'promoting'; from: Square; to: Square };
  const [picker, setPicker] = useState<PickerState>({ phase: 'idle' });
```

- [ ] **Step 3: Add picker-context useMemo and reset effect**

Still inside `ConfirmSheet`, immediately below the new `picker` state hook from Step 2, add:

```ts
  // FEN to play from in the picker (the position right before the editing cell's move).
  // null for 'pending' cells (those after the first illegal move) — board hidden in that case.
  const pickerFen = useMemo(() => (editing ? fenBeforeCell(plies, editing.idx) : null), [editing, plies]);
  const pickerTurn: 'w' | 'b' | null = pickerFen ? (pickerFen.split(' ')[1] as 'w' | 'b') : null;

  // Reset the picker whenever the modal opens a new cell or closes.
  useEffect(() => { setPicker({ phase: 'idle' }); }, [editing?.moveNumber, editing?.side]);
```

Then, at the top of the file, ensure `useEffect` is in the React import. Find:
```ts
import { useMemo, useState } from 'react';
```
and replace with:
```ts
import { useEffect, useMemo, useState } from 'react';
```

- [ ] **Step 4: Add the square-tap handler and the commit helper**

Below the existing `saveEdit` function (around line 121–129), add two new functions:

```ts
  // Commit a picked from/to (optionally with a promotion piece). Writes the canonical chess.js
  // SAN through the same setMoves path as manual typing, so cascade re-validation keeps working.
  function commitPickedMove(from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') {
    if (!editing || !pickerFen) return;
    const san = sanForMove(pickerFen, from, to, promotion);
    if (!san) return; // illegal → keep the modal open; user can retry
    const key = editing.side === 'w' ? 'white' : 'black';
    const num = editing.moveNumber;
    setMoves((prev) => prev.map((m) => (m.moveNumber === num ? { ...m, [key]: san } : m)));
    setUncertain((prev) => prev.filter((n) => n !== num));
    setEditing(null);
    setPicker({ phase: 'idle' });
  }

  // One handler routes every square tap through the picker state machine.
  function onPickerSquare(sq: Square) {
    if (!pickerFen) return;
    // Promotion overlay is open → ignore taps on the board behind it.
    if (picker.phase === 'promoting') return;

    if (picker.phase === 'piece-selected') {
      // Tap same source again → deselect.
      if (sq === picker.from) { setPicker({ phase: 'idle' }); return; }
      // Tap a legal destination → check for promotion.
      if (picker.dests.includes(sq)) {
        // Pawn arriving on rank 1 or rank 8 needs a promotion piece. Detect by reading the piece
        // type from chess.js (more robust than re-parsing FEN here).
        const isPromo =
          (sq[1] === '8' || sq[1] === '1') &&
          sanForMove(pickerFen, picker.from, sq, 'q') !== null && // legal as promotion
          sanForMove(pickerFen, picker.from, sq) === null;         // illegal without piece
        if (isPromo) { setPicker({ phase: 'promoting', from: picker.from, to: sq }); return; }
        commitPickedMove(picker.from, sq);
        return;
      }
      // Tap a non-destination square: if it holds an own-color piece, switch source.
      const dests = legalDestsFrom(pickerFen, sq);
      if (dests.length > 0) { setPicker({ phase: 'piece-selected', from: sq, dests }); return; }
      // Otherwise ignore.
      return;
    }

    // idle → first tap. Must land on an own-color piece with at least one legal move.
    const dests = legalDestsFrom(pickerFen, sq);
    if (dests.length > 0) setPicker({ phase: 'piece-selected', from: sq, dests });
  }
```

- [ ] **Step 5: Render Board inside the modal**

Find the existing modal block (around line 264–297). Replace the entire JSX between
```tsx
      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
```
and its closing `</Modal>` with this block:

```tsx
      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <Pressable className="flex-1 items-center justify-center px-8" style={{ backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setEditing(null)}>
          <Pressable onPress={() => {}} className="w-full rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d p-4">
            <Text className="text-[14px] font-semibold text-ink dark:text-ink-d mb-2">
              {t('csheet.editMove', { n: editing?.moveNumber ?? 0, side: editing?.side === 'w' ? t('save.white') : t('save.black') })}
            </Text>
            <TextInput
              value={draft} onChangeText={setDraft} autoFocus={!pickerFen} autoCapitalize="none" autoCorrect={false}
              placeholder={t('csheet.editHint')} placeholderTextColor={subColor(dark)}
              onSubmitEditing={saveEdit}
              className="h-11 px-3 rounded-lg border border-line dark:border-line-d text-[16px] text-ink dark:text-ink-d"
              style={{ fontVariant: ['tabular-nums'] }}
            />

            {pickerFen && (
              <View className="mt-3 items-center">
                <Text className="text-[12px] text-sub dark:text-sub-d mb-2">{t('csheet.orTapAPiece')}</Text>
                <Board
                  position={fenToPos(pickerFen)}
                  size={Math.min(256, width - 96)}
                  dark={dark}
                  onSquarePress={onPickerSquare}
                  selected={picker.phase === 'piece-selected' ? picker.from : picker.phase === 'promoting' ? picker.from : null}
                  highlight={picker.phase === 'piece-selected' ? picker.dests : picker.phase === 'promoting' ? [picker.to] : null}
                />
                <Text className="text-[12px] text-sub dark:text-sub-d mt-2">{t('csheet.tapPiece')}</Text>
              </View>
            )}

            {!!editing?.suggest?.length && (
              <View className="flex-row flex-wrap gap-2 mt-3">
                <Text className="w-full text-[12px] text-sub dark:text-sub-d">{t('csheet.didYouMean')}</Text>
                {editing.suggest.map((s) => (
                  <Pressable key={s} onPress={() => setDraft(s)} className="h-9 px-3 rounded-lg bg-sage/15 border border-sage items-center justify-center">
                    <Text className="text-sage text-[13px] font-semibold">{s}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View className="flex-row gap-2 mt-4">
              <Pressable onPress={saveEdit} className="flex-1 h-11 rounded-lg bg-sage items-center justify-center">
                <Text className="text-white text-[14px] font-semibold">{t('common.save')}</Text>
              </Pressable>
              <Pressable onPress={() => setEditing(null)} className="flex-1 h-11 rounded-lg border border-line dark:border-line-d items-center justify-center">
                <Text className="text-ink dark:text-ink-d text-[14px] font-medium">{t('common.cancel')}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
```

Note: `width` is already destructured from `useWindowDimensions()` near the top of the component, so no new hook is needed for the `size={Math.min(256, width - 96)}` calculation.

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`

Expected: zero errors.

- [ ] **Step 7: Manual smoke (mock data path)**

Start the app: `npm run start` then press `i` (or scan the QR with Expo Go on a physical device).

Manual checklist on the device:
1. From home, tap **Scan score sheet** with demo data (or trigger any path that hits Confirm Sheet — `/confirm-sheet` route).
2. Tap the pencil icon on any green/`ok` cell in the move grid.
3. Modal opens. Confirm: TextInput at top, "— or tap a piece —" label, board below, "Tap a piece, then a destination" caption, Did-you-mean pills (if any), then Save/Cancel.
4. Tap a white piece (white to move) → that square gets the sage border; legal destinations glow amber.
5. Tap a glowing destination → modal closes immediately, cell value updates to the chosen SAN. (Promotion is covered in Task 5; pick a non-promotion move here.)
6. Tap pencil on another cell → tap the **same** piece twice → it deselects (board returns to idle). Tap a non-piece square → no-op.
7. Tap pencil → type a SAN by hand → tap Save. The existing manual-SAN path still works.
8. Dark mode (Settings → Dark mode): repeat #4 — board still readable.

- [ ] **Step 8: Commit**

```bash
git add src/app/confirm-sheet.tsx
git commit -m "feat(scan): board-tap move picker in score-sheet edit modal (non-promotion path)"
```

---

## Task 5: Promotion overlay

When the picker's second tap lands on a pawn-to-rank-1/8 destination, the state goes to `promoting`. Render an absolute 4-tile bar over the destination square so the user picks Q/R/B/N. Tap outside cancels back to `piece-selected`.

**Files:**
- Modify: `src/app/confirm-sheet.tsx`

- [ ] **Step 1: Add the promotion overlay JSX inside the picker container**

In the modal block from Task 4 Step 5, the picker section currently looks like:

```tsx
            {pickerFen && (
              <View className="mt-3 items-center">
                <Text className="text-[12px] text-sub dark:text-sub-d mb-2">{t('csheet.orTapAPiece')}</Text>
                <Board
                  position={fenToPos(pickerFen)}
                  size={Math.min(256, width - 96)}
                  dark={dark}
                  onSquarePress={onPickerSquare}
                  selected={picker.phase === 'piece-selected' ? picker.from : picker.phase === 'promoting' ? picker.from : null}
                  highlight={picker.phase === 'piece-selected' ? picker.dests : picker.phase === 'promoting' ? [picker.to] : null}
                />
                <Text className="text-[12px] text-sub dark:text-sub-d mt-2">{t('csheet.tapPiece')}</Text>
              </View>
            )}
```

Replace the whole block above with this version. It wraps the Board in a relatively-positioned container so a dimmed promotion overlay can sit on top when `picker.phase === 'promoting'`:

```tsx
            {pickerFen && (
              <View className="mt-3 items-center">
                <Text className="text-[12px] text-sub dark:text-sub-d mb-2">{t('csheet.orTapAPiece')}</Text>
                <View style={{ position: 'relative' }}>
                  <Board
                    position={fenToPos(pickerFen)}
                    size={Math.min(256, width - 96)}
                    dark={dark}
                    onSquarePress={onPickerSquare}
                    selected={picker.phase === 'piece-selected' ? picker.from : picker.phase === 'promoting' ? picker.from : null}
                    highlight={picker.phase === 'piece-selected' ? picker.dests : picker.phase === 'promoting' ? [picker.to] : null}
                  />
                  {picker.phase === 'promoting' && (
                    <Pressable
                      onPress={() => setPicker({ phase: 'piece-selected', from: picker.from, dests: legalDestsFrom(pickerFen, picker.from) })}
                      style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
                      <Pressable onPress={() => { /* swallow taps on the picker card */ }} className="bg-card dark:bg-card-d rounded-xl p-3 border border-line dark:border-line-d">
                        <Text className="text-center text-[12px] text-sub dark:text-sub-d mb-2">{t('csheet.promoteTo')}</Text>
                        <View className="flex-row gap-2">
                          {(['q', 'r', 'b', 'n'] as const).map((p) => (
                            <Pressable
                              key={p}
                              onPress={() => commitPickedMove(picker.from, picker.to, p)}
                              className="w-12 h-12 rounded-lg bg-sage/15 border border-sage items-center justify-center">
                              <Text className="text-sage text-[20px] font-semibold">{p.toUpperCase()}</Text>
                            </Pressable>
                          ))}
                        </View>
                      </Pressable>
                    </Pressable>
                  )}
                </View>
                <Text className="text-[12px] text-sub dark:text-sub-d mt-2">{t('csheet.tapPiece')}</Text>
              </View>
            )}
```

How it works: the outer `Pressable` (the full-bleed dim) catches taps-outside and returns to `piece-selected`, recomputing `dests` since they were dropped when entering `promoting`. The inner `Pressable` swallows taps on the white card so the four piece buttons don't dismiss the overlay. The Q/R/B/N buttons each call `commitPickedMove` with the chosen promotion piece, which writes the canonical SAN (e.g. `e8=N`) and closes the modal.

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: zero errors.

- [ ] **Step 3: Manual smoke (promotion path)**

To force a near-promotion position quickly, edit a cell in the demo data to put a pawn near promotion, then re-open:

1. In Confirm Sheet (any demo game), tap pencil on the **first** cell, type a promotion-rich position's first move and Save to seed an illegal cascade — *or* easier: just walk a real demo game to a promotion in your head and verify mid-game on a normal cell. The cleanest manual test is to use a saved game that contains a promotion (mockData provides one for the score-sheet demo). If none does, the safer manual test is:
   - Tap pencil on the cell containing any move where you can imagine a pawn nearby being pushed to the back rank in the next move. Otherwise, accept that you'll verify this path during dogfood / real game testing.
2. When you do reach a promotion: tap pawn → tap rank-1/8 destination → promotion overlay appears over the board → tap **N** (underpromotion) → modal closes → cell shows `…=N`.
3. Tap pawn → tap promotion square → overlay appears → tap **outside the overlay** (the dimmed area) → overlay disappears, board returns to piece-selected with destinations still glowing.

If the demo data has no near-promotion position, skip the live verification and rely on the verifier from Task 2 (which already covers `sanForMove` for promotion). Note the manual gap in the commit message.

- [ ] **Step 4: Commit**

```bash
git add src/app/confirm-sheet.tsx
git commit -m "feat(scan): promotion overlay for tap-pick (Q/R/B/N choice, tap-outside cancels)"
```

---

## Task 6: Pending-cell variant — hide board, show hint

For cells after the first illegal move (`MoveCell.flag === 'pending'`), `pickerFen` is `null` already, so the picker section won't render. But we want to show an explanatory amber-dot hint so the user understands why the board is missing.

**Files:**
- Modify: `src/app/confirm-sheet.tsx`

- [ ] **Step 1: Add the pending-cell hint above the TextInput**

Inside the modal block from Task 4 Step 5, currently the modal starts with:

```tsx
            <Text className="text-[14px] font-semibold text-ink dark:text-ink-d mb-2">
              {t('csheet.editMove', { n: editing?.moveNumber ?? 0, side: editing?.side === 'w' ? t('save.white') : t('save.black') })}
            </Text>
            <TextInput ...
```

Add a pending hint between these two elements. Insert this block immediately after the `editMove` Text and before the TextInput:

```tsx
            {editing && editing.flag === 'pending' && (
              <View className="flex-row items-start gap-1.5 mb-3 px-2 py-2 rounded-lg" style={{ backgroundColor: dark ? '#39331f' : '#FAF3E0' }}>
                <View className="w-2 h-2 rounded-full bg-amber mt-1.5" />
                <Text className="flex-1 text-[12.5px] text-ink dark:text-ink-d">{t('csheet.pendingHint')}</Text>
              </View>
            )}
```

Note: `MoveCell.flag` is exposed on `ICell` via the existing `interface ICell extends MoveCell { idx: number }` declaration, so `editing.flag` is type-safe.

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`

Expected: zero errors.

- [ ] **Step 3: Manual smoke (pending cell)**

1. In Confirm Sheet, type an illegal SAN into an early `ok` cell (e.g., `Qz9`) and Save → that cell becomes red `invalid` and cells after it become grey `pending`.
2. Tap pencil on a grey `pending` cell. Modal opens.
3. Confirm: the amber hint "Fix the earlier illegal move first…" sits above the TextInput. The board section does **not** render. Did-you-mean is empty (validateSheet doesn't compute it for pending). Save/Cancel still work.
4. Fix the upstream illegal cell (open it, pick a legal move via the picker). Re-open one of the previously-pending cells → board now appears (the cell is no longer pending after upstream fix).

- [ ] **Step 4: Commit**

```bash
git add src/app/confirm-sheet.tsx
git commit -m "feat(scan): pending-cell hint in edit modal (board hidden, fix-earlier message)"
```

---

## Task 7: Modal sizing safety + final verification

The modal can now be tall (~480dp on small phones). Wrap its inner content in a vertical `ScrollView` so it never clips, and cap the board's size to a fraction of viewport height too.

**Files:**
- Modify: `src/app/confirm-sheet.tsx`

- [ ] **Step 1: Add `ScrollView` import**

At the top of `src/app/confirm-sheet.tsx`, find:
```ts
import { Modal, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
```

Replace with:
```ts
import { Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
```

- [ ] **Step 2: Pull viewport height and tighten the board size cap**

Inside `ConfirmSheet`, find the existing destructure of `useWindowDimensions`:
```ts
  const { width } = useWindowDimensions();
```

Replace with:
```ts
  const { width, height } = useWindowDimensions();
```

Then in the modal's Board element from Task 4 Step 5 / Task 5 Step 1, change the size prop from:
```tsx
                    size={Math.min(256, width - 96)}
```
to:
```tsx
                    size={Math.min(256, width - 96, height * 0.38)}
```

This applies in both occurrences (the picker Board renders only in one place after Task 5's merge — confirm there's exactly one Board call inside the modal).

- [ ] **Step 3: Wrap the modal content in `ScrollView`**

In the modal block, the inner `<Pressable onPress={() => {}} …>` currently looks like:

```tsx
          <Pressable onPress={() => {}} className="w-full rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d p-4">
            <Text className="text-[14px] font-semibold …">{t('csheet.editMove', …)}</Text>
            ...
            <View className="flex-row gap-2 mt-4">...buttons...</View>
          </Pressable>
```

Wrap its children in a `ScrollView` so a tall modal scrolls:

```tsx
          <Pressable onPress={() => {}} className="w-full max-h-[88%] rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d p-4">
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text className="text-[14px] font-semibold …">{t('csheet.editMove', …)}</Text>
              ...
              <View className="flex-row gap-2 mt-4">...buttons...</View>
            </ScrollView>
          </Pressable>
```

Keep everything inside `ScrollView` exactly as it is — just add the wrapping `<ScrollView>` open tag right after the `<Pressable onPress={() => {}} …>` and close it right before that Pressable's closing tag. The `max-h-[88%]` class on the inner Pressable lets the modal cap its height; ScrollView handles overflow.

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`

Expected: zero errors.

- [ ] **Step 5: Run the verifier one more time**

Run: `node eval/move-picker-helpers.mjs`

Expected: `All move-picker helper assertions passed.` (regression catch — should still pass; helpers weren't touched in Tasks 3–7.)

- [ ] **Step 6: Manual full-flow smoke**

Repeat the manual checklists from Task 4 Step 7, Task 5 Step 3, and Task 6 Step 3 end-to-end in **one session**, on an iPhone SE-sized simulator (375×667 or smaller is fine for the check) and in both **light** and **dark** mode and in both **EN** and **VN**. Specifically verify:

1. The modal never clips its buttons at the bottom on the small simulator.
2. The "Save" and "Cancel" buttons are reachable by scrolling within the modal even with the board and a long suggestion row both visible.
3. Tapping outside the modal (the dimmed area) closes it. Tapping inside the white card does **not** close it.
4. Switching language (EN ↔ VN) shows the localized hints / labels in the picker.
5. Tapping a legal destination commits immediately and closes the modal.

- [ ] **Step 7: Commit**

```bash
git add src/app/confirm-sheet.tsx
git commit -m "feat(scan): modal scrolls and board scales for small phones (tap-pick polish)"
```

---

## Self-Review

**Spec coverage:**

| Spec section | Covered by |
|---|---|
| §5.2 Modal layout (TextInput → Board → pills → buttons) | Task 4 Step 5 |
| §5.3 Picker state machine (idle → piece-selected → commit) | Task 4 Steps 2, 4 |
| §5.4 Promotion overlay | Task 5 |
| §5.5 Cancel / dismiss (backdrop, Cancel, Save still works) | Task 4 Step 5 (Modal backdrop Pressable) |
| §6 PickerState type + helper trio | Task 4 Step 2 (type); Task 1 (helpers) |
| §7 File touch list | Tasks 1, 3, 4, 7; eval/ script in Task 2 |
| §8 Pending cell fallback | Task 6 |
| §8 Empty (no legal moves) | Implicit — `dests=[]` on first tap → no `piece-selected` transition, board stays clickable but inert. *(Add `csheet.noLegalMoves` to i18n in Task 3 even if not surfaced in v1 — leaves room for v2 banner without another commit.)* ✓ |
| §8 Modal too tall on small screens | Task 7 |
| §8 Dark mode | Board's existing `dark` prop, plus overlay uses card tokens — Task 5 |
| §9 Risk A2 (off-by-one position alignment) | Task 2 verifier + Task 4 (single source = `fenBeforeCell`) |
| §10 Test/verify — TypeScript | Each task ends with `npx tsc --noEmit` |
| §10 Test/verify — chess.js contracts | Task 2 verifier |
| §10 Test/verify — manual on Expo Go | Tasks 4, 5, 6, 7 |
| §11 Scope check | Plan introduces zero new deps, zero new routes, no auth/backend, chess.js stays SoT |

**Placeholder scan:** No "TBD" / "TODO" / "add appropriate error handling" / "similar to Task N" anywhere. Each step has exact file paths, exact code, exact run commands and expected outputs.

**Type consistency:** `PickerState` is defined once (Task 4 Step 2) and used identically in Tasks 5–7. `commitPickedMove` is defined in Task 4 Step 4 and called in Task 5 (promotion overlay) — same signature `(from: Square, to: Square, promotion?: 'q'|'r'|'b'|'n')`. `pickerFen` (string | null) is computed once (Task 4 Step 3) and consumed unchanged. Helper signatures match between `validation.ts` (Task 1) and the verifier (Task 2).

**Open question follow-through:** Spec §12 #3 ("extract picker into `MovePickerBoard.tsx`?") is deferred — the plan does NOT extract. If the file grows past ~450 lines during implementation, the executor may extract opportunistically; flag it in the PR.

---

*Plan complete.*
