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
  whiteAccuracy: number;                // 0–100
  blackAccuracy: number;
  counts: { white: QualityCounts; black: QualityCounts };
  keyMoments: KeyMoment[];              // biggest blunders/mistakes, worst first
}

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

// Lichess' per-move accuracy curve from win-% loss → 0–100.
function moveAccuracy(wpLoss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

const mean = (a: number[]): number => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 100);
const round1 = (x: number): number => Math.round(x * 10) / 10;

// `evals[p]` = eval of the position BEFORE ply p (so its length is plies.length + 1). The mover's
// win% before their move minus their win% after = the points they conceded.
export function reviewGame(plies: Ply[], evals: PositionEval[]): GameReview {
  const quality: (MoveQuality | undefined)[] = [];
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];
  const counts = {
    white: { blunder: 0, mistake: 0, inaccuracy: 0 },
    black: { blunder: 0, mistake: 0, inaccuracy: 0 },
  };
  const keyMoments: KeyMoment[] = [];

  for (let i = 0; i < plies.length; i++) {
    const before = evals[i];
    const after = evals[i + 1];
    if (!before || !after) { quality.push(undefined); continue; }
    const white = i % 2 === 0;
    const wWhiteBefore = whiteWp(before);
    const wWhiteAfter = whiteWp(after);
    const moverBefore = white ? wWhiteBefore : 100 - wWhiteBefore;
    const moverAfter = white ? wWhiteAfter : 100 - wWhiteAfter;
    const wpLoss = Math.max(0, moverBefore - moverAfter);

    const q = classify(wpLoss);
    quality.push(q);
    (white ? whiteAccs : blackAccs).push(moveAccuracy(wpLoss));
    const c = white ? counts.white : counts.black;
    if (q === 'blunder') c.blunder++;
    else if (q === 'mistake') c.mistake++;
    else if (q === 'inaccuracy') c.inaccuracy++;
    if (q === 'blunder' || q === 'mistake') keyMoments.push({ ply: i, quality: q, wpLoss, san: plies[i].san });
  }

  keyMoments.sort((a, b) => b.wpLoss - a.wpLoss);
  return {
    quality,
    whiteAccuracy: round1(mean(whiteAccs)),
    blackAccuracy: round1(mean(blackAccs)),
    counts,
    keyMoments: keyMoments.slice(0, 4),
  };
}
