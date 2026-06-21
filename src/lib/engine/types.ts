// Engine abstraction — one interface, swappable backends (WASM WebView, Lichess, native).

import type { MultiPVLine } from '@/types/chess';

export interface AnalyzeOptions {
  multipv?: number; // default 3
  depth?: number;   // default 16
  signal?: AbortSignal;
  // Skip the Lichess cloud round-trip and go straight to the local engine. Used by the full-game
  // review loop: ~N sequential network hops dominate its runtime, and mixing cloud (deep) with WASM
  // (shallow) evals across moves creates false eval swings → mis-graded moves.
  noCloud?: boolean;
  // Skip `ucinewgame` so the engine KEEPS its transposition table from the previous search. The review
  // loop grades consecutive positions of one game (each a single move apart), whose search trees
  // overlap heavily — clearing the TT every ply throws away exactly what the next ply reuses. Pass true
  // for every position after the first to keep the TT warm: big speed-up, same depth, same accuracy.
  keepHash?: boolean;
}

export interface EngineResult {
  fen: string;
  lines: MultiPVLine[]; // sorted best→worst, evals from White's perspective
  source: 'native' | 'wasm' | 'lichess' | 'mock';
  depth: number;
}

export interface ChessEngine {
  analyze(fen: string, opts?: AnalyzeOptions): Promise<EngineResult>;
}
