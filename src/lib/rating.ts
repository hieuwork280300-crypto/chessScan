// In-app App Store / Play rating prompt.
//
// We use the OS-native review flow (StoreKit's SKStoreReviewController on iOS, the In-App Review
// API on Android) via expo-store-review. The system decides whether to actually show the sheet and
// throttles it (Apple: at most 3 prompts/year, no-op once the user has rated) — so we only nudge it
// at a genuinely positive moment and never build our own UI on top.
//
// Trigger policy: fire after the user's 2nd successful game SAVE — saving is a deliberate "this was
// useful" signal, so those users are the best rating candidates. We ask at most once, ever.

import * as StoreReview from 'expo-store-review';
import { loadReviewMeta, saveReviewMeta } from '@/lib/storage';

const PROMPT_AFTER_SAVES = 2;

// Call right after a game is successfully saved. Safe to call on every save: it counts, then asks
// at most once. Never throws — a rating prompt must never break the save flow.
export async function noteSaveAndMaybeAskForReview(): Promise<void> {
  try {
    const meta = await loadReviewMeta();
    if (meta.prompted) return;

    const saves = meta.saves + 1;
    if (saves < PROMPT_AFTER_SAVES) {
      await saveReviewMeta({ saves, prompted: false });
      return;
    }

    // Only mark as prompted if the OS actually has the capability to show the sheet, so a build
    // where review isn't available (e.g. no store) can still ask on a later, capable build.
    const canAsk = (await StoreReview.hasAction()) && (await StoreReview.isAvailableAsync());
    if (!canAsk) {
      await saveReviewMeta({ saves, prompted: false });
      return;
    }

    await StoreReview.requestReview();
    await saveReviewMeta({ saves, prompted: true });
  } catch {
    // ignore — never let the rating prompt affect the user's flow
  }
}
