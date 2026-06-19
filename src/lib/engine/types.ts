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
