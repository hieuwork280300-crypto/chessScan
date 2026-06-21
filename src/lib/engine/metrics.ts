// Lightweight in-process counters for engine activity — read by the dev metrics overlay to show how
// hard the engine is working (the app's main heat source). Pure JS, no native deps. Mutated by the
// native/WASM analyze paths; the overlay polls it. Cheap enough to leave compiled in (the overlay that
// reads it only mounts in __DEV__).

export const engineMetrics = {
  active: 0, // searches currently in flight
  total: 0, // searches started this session
  lastMs: 0, // wall-clock duration of the most recently finished search
  lastAt: 0, // timestamp (ms) the last search finished
};

// Returns the start timestamp; pass it back to searchEnded() to record the duration.
export function searchStarted(): number {
  engineMetrics.active += 1;
  engineMetrics.total += 1;
  return Date.now();
}

export function searchEnded(startedAt: number): void {
  engineMetrics.active = Math.max(0, engineMetrics.active - 1);
  engineMetrics.lastMs = Date.now() - startedAt;
  engineMetrics.lastAt = Date.now();
}
