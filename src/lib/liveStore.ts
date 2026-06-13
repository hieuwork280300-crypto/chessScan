// Live OTB recording session — accumulates the moves built up from successive board scans.
// In-memory (like scanStore); the session lives only while you're recording a game.

export interface LiveSession {
  baseFen: string;     // position the recording started from (set by the FIRST scan)
  currentFen: string;  // full FEN after the last recorded move ('' until the first scan)
  sans: string[];      // moves recorded so far, in order (SAN)
}

let session: LiveSession | null = null;

export function startLive(): LiveSession {
  session = { baseFen: '', currentFen: '', sans: [] };
  return session;
}
export function getLive(): LiveSession | null {
  return session;
}
// First scan establishes the starting position (records can begin at any point in the game).
export function setLiveBase(fen: string): void {
  if (!session) return;
  session.baseFen = fen;
  session.currentFen = fen;
  session.sans = [];
}
export function appendLive(sans: string[], newFen: string): void {
  if (!session || sans.length === 0) return;
  session.sans.push(...sans);
  session.currentFen = newFen;
}
// Undo the last recorded move (a misread that slipped through). Replays from base to rebuild the FEN.
export function popLive(rebuildFen: (sans: string[]) => string): void {
  if (!session || session.sans.length === 0) return;
  session.sans.pop();
  session.currentFen = rebuildFen(session.sans);
}
export function clearLive(): void {
  session = null;
}
