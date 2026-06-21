// Native Stockfish (react-native-stockfish, Stockfish 17 native) — the FAST on-device engine
// (multi-threaded, NNUE). On a real device a depth-14 multipv-3 search finishes in ~150ms.
//
// Accessed DEFENSIVELY through NativeModules (NOT the library's index, which throws at import when
// the native module isn't linked). A build made BEFORE this module was added simply reports
// `isNativeEngineAvailable() === false`, and the caller falls back to the WASM engine — never a
// crash. After a rebuild that links it, analyze() automatically routes here.
//
// Resolution strategy: we resolve a search the moment the engine reports the deepest requested PV at
// the target depth — we do NOT wait for the `bestmove` line. The library delivers `bestmove` late and
// sometimes empty (its output reader had a per-line delay; see the patch), so depending on it stalled
// every search to the timeout. The depth-N info line is printed exactly as the search completes, so
// resolving on it is both correct and instant.

import { NativeEventEmitter, NativeModules, type EmitterSubscription } from 'react-native';
import { sideToMove, toWhiteCp, toWhiteMate, uciPvToPlies } from '@/lib/engine/uci';
import { searchStarted, searchEnded } from '@/lib/engine/metrics';
import type { AnalyzeOptions, EngineResult } from '@/lib/engine/types';
import type { MultiPVLine } from '@/types/chess';

interface NativeSF {
  stockfishLoop(): void;
  sendCommandToStockfish(command: string): void;
  stopStockfish(): void;
}

// Same module object the library wraps — present only once the native code is linked into the build.
const native = (NativeModules as Record<string, unknown>).ReactNativeStockfish as NativeSF | undefined;

// Search threads. iPhones have 2 performance + 4 efficiency cores; a 3rd Stockfish thread spills onto
// a slow efficiency core — it adds heat and battery drain for almost no extra speed, and that sustained
// 3-core load is what made the device run hot. 2 threads pins the two performance cores (where NNUE
// search actually scales), leaves the JS/UI thread headroom, and stays safe on a 4-core emulator.
// Stockfish tolerates Threads > cores (just less efficient), so this never breaks.
const NATIVE_THREADS = 2;

export function isNativeEngineAvailable(): boolean {
  return !!native;
}

// Per-PV data collected DURING the search — the raw `uci` move list, NOT yet a SAN ply array. We defer
// uciPvToPlies (which builds a chess.js board and replays the moves) to settle time: running it on
// every info line churned the JS heap hard enough to OOM Hermes over a long session, and the
// intermediate lines get overwritten anyway. Only the final ~multipv lines ever need their plies.
interface RawLine { evalCp: number; scoreMate?: number; uci: string[] }

interface Pending {
  fen: string;
  turn: 'w' | 'b';
  multipv: number;
  depth: number;
  lines: Map<number, RawLine>;
  resolve: (r: EngineResult) => void;
  reject: (e: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
  grace: ReturnType<typeof setTimeout> | null; // brief window to collect the remaining PVs at depth
  startedAt: number;
}

let started = false;
let ready = false;
let sub: EmitterSubscription | null = null;
let pending: Pending | null = null;
let queue: (() => void)[] = [];

function send(cmd: string): void {
  native?.sendCommandToStockfish(cmd);
}

function parseInfo(line: string) {
  if (!line.startsWith('info') || line.indexOf(' pv ') < 0 || line.indexOf('score') < 0) return null;
  const t = line.split(/\s+/);
  const idx = (k: string) => t.indexOf(k);
  const depth = parseInt(t[idx('depth') + 1] || '0', 10);
  const multipv = parseInt(t[idx('multipv') + 1] || '1', 10);
  const si = idx('score');
  const stype = t[si + 1];
  const sval = parseInt(t[si + 2], 10);
  if (Number.isNaN(sval)) return null; // malformed/truncated line → ignore, don't poison the eval
  // Aspiration-window probes report a provisional (lower/upper-bound) score with a partial PV; don't
  // let one trigger an early resolve — wait for the exact score at this depth.
  const bound = line.indexOf('lowerbound') >= 0 || line.indexOf('upperbound') >= 0;
  const uci = t.slice(idx('pv') + 1);
  return { depth, multipv, stype, sval, uci, bound };
}

// Build the public MultiPVLine[] from the raw per-PV data — computing each PV's SAN ply list HERE
// (once, at resolve time) instead of on every info line. Used by every settle path below.
function buildLines(p: Pending): MultiPVLine[] {
  return [...p.lines.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => ({
    evalCp: r.evalCp,
    scoreMate: r.scoreMate,
    plies: uciPvToPlies(p.fen, r.uci, 12),
  }));
}

// Settle a search exactly once. Idempotent via the `pending === p` guard (the depth-resolve, the grace
// timer and the timeout can all race). Tells the engine to `stop` so it doesn't keep grinding the
// (already-answered) search in the background and pin a core.
function settle(p: Pending): void {
  if (pending !== p) return;
  pending = null;
  if (p.grace) { clearTimeout(p.grace); p.grace = null; }
  clearTimeout(p.timer);
  send('stop'); // search is already done/answered; halt any residual work. Its bestmove is ignored.
  p.resolve({ fen: p.fen, lines: buildLines(p), source: 'native', depth: p.depth });
}

// The native side batches multiple UCI lines into one event (joined by '\n') to cut bridge overhead.
function onLine(payload: string): void {
  if (payload.indexOf('\n') < 0) { handleLine(payload); return; }
  for (const line of payload.split('\n')) { if (line) handleLine(line); }
}
function handleLine(line: string): void {
  if (line.indexOf('readyok') >= 0) {
    ready = true;
    const q = queue; queue = [];
    q.forEach((fn) => fn());
    return;
  }
  const p = pending;
  if (!p) return; // no search in flight: ignore stray output
  // NOTE: `bestmove` lines are ignored entirely. This library delivers them late and often truncated
  // (e.g. "bestmove " with no move), and a stray one from a just-`stop`ped search would otherwise
  // settle the NEXT search by mistake. We resolve purely on the depth-N info line below. Terminal
  // positions (no legal move → no scored PV) never reach the engine: the caller filters them out.
  const info = parseInfo(line);
  if (!info || info.multipv > p.multipv) return;
  const isMate = info.stype === 'mate';
  p.lines.set(info.multipv, {
    evalCp: isMate ? (toWhiteMate(info.sval, p.turn) > 0 ? 10000 : -10000) : toWhiteCp(info.sval, p.turn),
    scoreMate: isMate ? toWhiteMate(info.sval, p.turn) : undefined,
    uci: info.uci, // raw — plies computed once at settle (see buildLines), not per info line
  });
  // Resolve the moment the search reaches the requested depth. When the deepest requested PV
  // (multipv === requested) is reported at target depth, every line is final → settle now.
  if (info.bound || info.depth < p.depth) return;
  if (info.multipv >= p.multipv) { settle(p); return; }
  // The top PV hit target depth; give the remaining PVs a brief window to arrive (covers positions
  // with fewer legal moves than the requested multipv, where the highest slot never appears).
  if (info.multipv === 1 && !p.grace) p.grace = setTimeout(() => settle(p), 200);
}

function ensureStarted(): void {
  if (started || !native) return;
  started = true;
  sub = new NativeEventEmitter(native as unknown as { addListener: () => void; removeListeners: () => void })
    .addListener('stockfish-output', onLine);
  native.stockfishLoop();
  send('uci');
  // Stockfish defaults to Threads=1 / Hash=16MB — single-core and a tiny TT. On mobile (4+ cores,
  // NNUE) the thread bump is most of the speed-up. Set both ONCE at startup. Hash is 64MB now that the
  // review loop keeps the TT warm across consecutive positions (opts.keepHash → no `ucinewgame`): a
  // bigger table actually fills and gets reused, so the grading pass reruns far fewer nodes. 64MB is
  // still a light native footprint on any modern phone.
  send('setoption name Threads value ' + NATIVE_THREADS);
  send('setoption name Hash value 64');
  send('isready');
}

export function nativeAnalyze(fen: string, opts: AnalyzeOptions = {}): Promise<EngineResult> {
  const multipv = opts.multipv ?? 3;
  const depth = opts.depth ?? 14;
  ensureStarted();
  const startedAt = searchStarted(); // dev-metrics counter (active/total/last-ms) for the heat overlay
  const promise = new Promise<EngineResult>((resolve, reject) => {
    let settled = false;
    // Overall guard. The first search after launch pays a one-time NNUE-load cost (a few seconds), so
    // this is generous; warm searches resolve in well under a second via depth-resolve.
    const guard = setTimeout(() => {
      if (settled) return;
      settled = true;
      const p = pending;
      if (p) { clearTimeout(p.timer); if (p.grace) clearTimeout(p.grace); pending = null; send('stop'); }
      if (p && p.lines.size) {
        resolve({ fen: p.fen, lines: buildLines(p), source: 'native', depth: p.depth });
      } else reject(new Error('native engine timeout'));
    }, 20000);
    const wrappedResolve = (r: EngineResult) => { if (settled) return; settled = true; clearTimeout(guard); resolve(r); };
    const wrappedReject = (e: unknown) => { if (settled) return; settled = true; clearTimeout(guard); reject(e); };
    const run = () => {
      const turn = sideToMove(fen);
      // Per-search timeout. Falls back to partial lines if the engine stalls (e.g. NNUE still loading
      // on the very first search). Resolve-on-depth normally fires long before this.
      const timer = setTimeout(() => {
        const p = pending;
        if (!p) return;
        if (p.lines.size) settle(p);
        else { pending = null; if (p.grace) clearTimeout(p.grace); send('stop'); wrappedReject(new Error('native depth timeout')); }
      }, 15000);
      pending = { fen, turn, multipv, depth, lines: new Map(), resolve: wrappedResolve, reject: wrappedReject, timer, grace: null, startedAt: Date.now() };
      // `ucinewgame` clears the transposition table. Skip it when keepHash is set (review loop, after
      // the first position) so the TT stays warm across consecutive same-game positions — the single
      // biggest speed-up for grading, with no change to depth or result.
      if (!opts.keepHash) send('ucinewgame');
      send('setoption name MultiPV value ' + multipv);
      send('position fen ' + fen);
      send('go depth ' + depth);
    };
    if (ready) run();
    else queue.push(run);
  });
  // Record the search end on EVERY settle path (resolve / reject / timeout). Both handlers swallow so
  // this never adds an unhandled rejection — the caller still gets the original promise to handle.
  promise.then(() => searchEnded(startedAt), () => searchEnded(startedAt));
  return promise;
}

// Warm the engine once (forces the NNUE network to load) so the first user-facing search isn't slow.
// Fire-and-forget; failure is harmless.
export function nativeWarmup(): void {
  if (!native) return;
  // depth 8 is enough to force the NNUE network to load (the point of warming up) while keeping the
  // one-time launch CPU spike — and the heat it produced — small.
  nativeAnalyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { multipv: 1, depth: 8 }).catch(() => {});
}

// Halt the current search and settle its promise (called when the consumer navigates away).
export function nativeStop(): void {
  const p = pending;
  if (p) { pending = null; clearTimeout(p.timer); if (p.grace) clearTimeout(p.grace); }
  send('stop');
  if (p) p.resolve({ fen: p.fen, lines: buildLines(p), source: 'native', depth: p.depth });
}
