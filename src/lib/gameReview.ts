// Chess.com-style game review: grade each move by how much win% the mover gave up versus the
// engine's best line, then roll that up into per-side accuracy and the game's key moments.
// Pure functions — the engine evals are computed in the Review screen and passed in here.

import { whiteShare } from '@/lib/board';
import type { Ply } from '@/types/chess';

export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

// White-perspective eval of a single position (centipawns, or a forced-mate distance).
export interface PositionEval { cp: number; mate?: number | null }

export interface QualityCounts { blunder: number; mistake: number; inaccuracy: number }
export interface KeyMoment { ply: number; quality: MoveQuality; wpLoss: number; san: string }

export interface GameReview {
  quality: (MoveQuality | undefined)[]; // one per ply (index 0 = White's 1st move)
  wpLoss: number[];                     // win-% lost per ply — kept so the Review screen can re-grade
                                        // a flagged move with a deeper eval, then re-summarise.
  whiteAccuracy: number;                // 0–100
  blackAccuracy: number;
  counts: { white: QualityCounts; black: QualityCounts };
  keyMoments: KeyMoment[];              // biggest blunders/mistakes, worst first
}

// Severity ranking so a deeper re-check can only DOWNGRADE a grade (never invent a worse one).
export const QUALITY_SEVERITY: Record<MoveQuality, number> = {
  best: 0, good: 1, inaccuracy: 2, mistake: 3, blunder: 4,
};

// win% (0–100) for WHITE at a position.
const whiteWp = (e: PositionEval): number => whiteShare(e.cp, e.mate ?? undefined);

// Classify by how many win-% points the mover lost vs the best move available to them.
function classify(wpLoss: number): MoveQuality {
  if (wpLoss < 2) return 'best';
  if (wpLoss < 5) return 'good';
  if (wpLoss < 10) return 'inaccuracy';
  if (wpLoss < 20) return 'mistake';
  return 'blunder';
}

// Grade ONE move from the eval BEFORE it (best play for the mover) and AFTER it (the actual result).
// The single grading primitive — exposed so the Review screen can re-grade a flagged move with a
// DEEPER eval (a shallow search mis-reads a sound sacrifice as a blunder; a deeper one corrects it).
export function regradeMove(before: PositionEval, after: PositionEval, white: boolean): { quality: MoveQuality; wpLoss: number } {
  const moverBefore = white ? whiteWp(before) : 100 - whiteWp(before);
  const moverAfter = white ? whiteWp(after) : 100 - whiteWp(after);
  const wpLoss = Math.max(0, moverBefore - moverAfter);
  return { quality: classify(wpLoss), wpLoss };
}

// Lichess' per-move accuracy curve from win-% loss → 0–100.
function moveAccuracy(wpLoss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

const mean = (a: number[]): number => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 100);
const round1 = (x: number): number => Math.round(x * 10) / 10;

// Roll per-ply (quality, wpLoss) into accuracy, counts and key moments. Split out from reviewGame so
// the Review screen can re-summarise after deep-re-checking (and downgrading) some flagged moves.
export function rebuildReview(plies: Ply[], quality: (MoveQuality | undefined)[], wpLoss: number[], startWhite = true): GameReview {
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];
  const counts = {
    white: { blunder: 0, mistake: 0, inaccuracy: 0 },
    black: { blunder: 0, mistake: 0, inaccuracy: 0 },
  };
  const keyMoments: KeyMoment[] = [];

  for (let i = 0; i < plies.length; i++) {
    const q = quality[i];
    if (!q) continue;
    const white = startWhite ? i % 2 === 0 : i % 2 === 1;
    (white ? whiteAccs : blackAccs).push(moveAccuracy(wpLoss[i]));
    const c = white ? counts.white : counts.black;
    if (q === 'blunder') c.blunder++;
    else if (q === 'mistake') c.mistake++;
    else if (q === 'inaccuracy') c.inaccuracy++;
    if (q === 'blunder' || q === 'mistake') keyMoments.push({ ply: i, quality: q, wpLoss: wpLoss[i], san: plies[i].san });
  }

  keyMoments.sort((a, b) => b.wpLoss - a.wpLoss);
  return {
    quality, wpLoss,
    whiteAccuracy: round1(mean(whiteAccs)),
    blackAccuracy: round1(mean(blackAccs)),
    counts,
    keyMoments: keyMoments.slice(0, 4),
  };
}

// `evals[p]` = eval of the position BEFORE ply p (so its length is plies.length + 1). The mover's
// win% before their move minus their win% after = the points they conceded.
// `startWhite` = does ply 0 belong to White? True for score sheets (standard start) and play-forward
// games from a white-to-move scan; false when the start position has Black to move. Defaults true so the
// score-sheet path is unchanged — this keeps grading correct if a Black-to-move game is ever graded.
export function reviewGame(plies: Ply[], evals: PositionEval[], startWhite = true): GameReview {
  const quality: (MoveQuality | undefined)[] = [];
  const wpLoss: number[] = [];
  for (let i = 0; i < plies.length; i++) {
    const before = evals[i];
    const after = evals[i + 1];
    if (!before || !after) { quality.push(undefined); wpLoss.push(0); continue; }
    const g = regradeMove(before, after, startWhite ? i % 2 === 0 : i % 2 === 1);
    quality.push(g.quality);
    wpLoss.push(g.wpLoss);
  }
  return rebuildReview(plies, quality, wpLoss, startWhite);
}
