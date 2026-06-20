// EngineProvider — mounts a hidden WebView running Stockfish (asm.js, single-thread, no
// native build) and exposes analyze(fen). Orchestration: try Lichess cloud first (instant
// for known positions), else run Stockfish in the WebView (works for ANY position).
// Swap in native react-native-stockfish later behind this same interface (EAS dev build).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { analyzeLichess } from '@/lib/engine/lichess';
import { isNativeEngineAvailable, nativeAnalyze, nativeStop, nativeWarmup } from '@/lib/engine/native';
import { uciPvToPlies, sideToMove, toWhiteCp, toWhiteMate } from '@/lib/engine/uci';
import type { AnalyzeOptions, EngineResult } from '@/lib/engine/types';
import type { MultiPVLine } from '@/types/chess';

// Stockfish (niklasf Emscripten build): a Web Worker script + sibling .wasm. We fetch the
// worker source, prepend Module.locateFile so the worker pulls the .wasm from the same CDN
// dir, and run it as a blob Worker (cross-origin Worker is blocked, blob isn't).
const SF_DIR = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/';
const SF_URL = SF_DIR + 'stockfish.js';

const HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body><script>
  var post = function(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} };
  window.onerror = function(msg){ post('@@error:'+msg); };
  (function(){
    fetch(${JSON.stringify(SF_URL)})
      .then(function(r){ if(!r.ok) throw new Error('fetch '+r.status); return r.text(); })
      .then(function(code){
        var shim = 'var Module={locateFile:function(p){return '+${JSON.stringify(JSON.stringify(SF_DIR))}+'+p;}};\\n';
        var blob = new Blob([shim+code], {type:'application/javascript'});
        var engine = new Worker(URL.createObjectURL(blob));
        engine.onmessage = function(e){ post(typeof e === 'string' ? e : (e && e.data) || ''); };
        engine.onerror = function(err){ post('@@error:worker '+(err && err.message || err)); };
        window.__cmd = function(c){ try{ engine.postMessage(c); }catch(err){ post('@@error:'+err); } };
        post('@@ready');
      })
      .catch(function(err){ post('@@error:'+err); });
  })();
</script></body></html>`;

interface PendingState {
  fen: string;
  turn: 'w' | 'b';
  multipv: number;
  lines: Map<number, MultiPVLine>;
  depth: number;
  resolve: (r: EngineResult) => void;
  reject: (e: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface EngineCtx {
  ready: boolean;
  available: boolean; // false if WASM failed to load (offline / CDN blocked)
  analyze: (fen: string, opts?: AnalyzeOptions) => Promise<EngineResult>;
  // Halt the current search so the worker stops pinning a CPU core. Call when the consumer
  // navigates away mid-analysis (otherwise Stockfish keeps grinding to depth in the background).
  stop: () => void;
}

const Ctx = createContext<EngineCtx | null>(null);

export function useEngine(): EngineCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useEngine must be used within <EngineProvider>');
  return v;
}

function parseInfo(line: string) {
  if (!line.startsWith('info') || line.indexOf(' pv ') < 0 || line.indexOf('score') < 0) return null;
  const t = line.split(/\s+/);
  const idx = (k: string) => t.indexOf(k);
  const multipv = parseInt(t[idx('multipv') + 1] || '1', 10);
  const si = idx('score');
  const stype = t[si + 1];
  const sval = parseInt(t[si + 2], 10);
  if (Number.isNaN(sval)) return null; // malformed/truncated line → ignore, don't poison the eval
  const uci = t.slice(idx('pv') + 1);
  return { multipv, stype, sval, uci };
}

export function EngineProvider({ children }: { children: ReactNode }) {
  const webRef = useRef<WebView>(null);
  const readyRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);
  const pending = useRef<PendingState | null>(null);
  const queue = useRef<(() => void)[]>([]);
  const searching = useRef(false); // a `go` is currently in flight on the worker
  const drains = useRef(0);        // # of stray `bestmove` replies to swallow after a `stop`

  const send = useCallback((cmd: string) => {
    webRef.current?.injectJavaScript(`window.__cmd && window.__cmd(${JSON.stringify(cmd)}); true;`);
  }, []);

  // Abandon the worker's current search so it stops burning CPU. Stockfish answers a `stop` with
  // exactly one `bestmove` for the halted search; that stray reply is swallowed via `drains` so it
  // can't be mistaken for the NEXT search's result. No-op if nothing is searching (so a `stop` is
  // never sent to an idle engine).
  const haltWorker = useCallback(() => {
    if (!searching.current) return;
    searching.current = false;
    drains.current += 1;
    send('stop');
  }, [send]);

  const finish = useCallback((p: PendingState) => {
    clearTimeout(p.timer);
    const lines = [...p.lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    p.resolve({ fen: p.fen, lines, source: 'wasm', depth: p.depth });
  }, []);

  const runWasm = useCallback((fen: string, opts: AnalyzeOptions) => {
    const multipv = opts.multipv ?? 3;
    const depth = opts.depth ?? 14;
    return new Promise<EngineResult>((resolve, reject) => {
      let settled = false;
      // Overall guard: never hang, even if the engine never becomes ready (CDN/wasm fail).
      const guard = setTimeout(() => {
        if (settled) return;
        settled = true;
        const p = pending.current;
        if (p) { clearTimeout(p.timer); pending.current = null; }
        haltWorker(); // stop the worker if it's still grinding, else it pins a core forever
        if (p && p.lines.size) finish({ ...p, resolve }); // resolve with partial if we have it
        else reject(new Error('engine timeout'));
      }, 18000);
      const wrappedResolve = (r: EngineResult) => { if (settled) return; settled = true; clearTimeout(guard); resolve(r); };
      const wrappedReject = (e: unknown) => { if (settled) return; settled = true; clearTimeout(guard); reject(e); };
      const start = () => {
        haltWorker(); // stop any still-running previous search before starting a new one
        const turn = sideToMove(fen);
        const timer = setTimeout(() => {
          const p = pending.current;
          pending.current = null;
          haltWorker(); // depth timeout: don't let the abandoned search keep running
          if (p && p.lines.size) finish(p);
          else wrappedReject(new Error('depth timeout'));
        }, 10000);
        pending.current = { fen, turn, multipv, lines: new Map(), depth, resolve: wrappedResolve, reject: wrappedReject, timer };
        send('ucinewgame');
        send('setoption name MultiPV value ' + multipv);
        send('position fen ' + fen);
        send('go depth ' + depth);
        searching.current = true; // a `go` is now in flight
      };
      if (readyRef.current) start();
      else queue.current.push(start);
    });
  }, [send, finish, haltWorker]);

  const onMessage = useCallback((e: WebViewMessageEvent) => {
    const line = e.nativeEvent.data;
    if (line === '@@ready') {
      readyRef.current = true;
      setReady(true);
      send('uci');
      send('isready');
      const q = queue.current; queue.current = [];
      q.forEach((fn) => fn());
      return;
    }
    if (line.startsWith('@@error:')) {
      setAvailable(false);
      searching.current = false; drains.current = 0; // worker is dead — reset, no bestmove is coming
      const p = pending.current;
      if (p) { clearTimeout(p.timer); pending.current = null; p.reject(new Error(line)); }
      return;
    }
    if (line.startsWith('bestmove')) {
      // Swallow the `bestmove` that a halted search emits, so it can't resolve the next search.
      if (drains.current > 0) { drains.current -= 1; return; }
      searching.current = false;
      const p = pending.current;
      if (p) { pending.current = null; finish(p); }
      return;
    }
    const p = pending.current;
    if (!p) return;
    const info = parseInfo(line);
    if (!info || info.multipv > p.multipv) return;
    const isMate = info.stype === 'mate';
    p.lines.set(info.multipv, {
      evalCp: isMate ? (toWhiteMate(info.sval, p.turn) > 0 ? 10000 : -10000) : toWhiteCp(info.sval, p.turn),
      scoreMate: isMate ? toWhiteMate(info.sval, p.turn) : undefined,
      plies: uciPvToPlies(p.fen, info.uci, 12),
    });
  }, [finish, send]);

  const analyze = useCallback(async (fen: string, opts: AnalyzeOptions = {}): Promise<EngineResult> => {
    // 1) Lichess fast path (instant for known positions; 404 → null quickly). Skipped for the
    // full-game review loop (noCloud), where the per-position network hop dominates runtime and
    // mixing cloud/WASM evals would mis-grade moves.
    if (!opts.noCloud) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1800);
      const li = await analyzeLichess(fen, opts.multipv ?? 3, controller.signal).catch(() => null);
      clearTimeout(t);
      if (li && li.lines.length) return li;
    }
    // 2) Native Stockfish (fast — multi-thread NNUE) when the module is linked into the build. On any
    // failure, fall through to the WASM engine so a flaky native path never breaks analysis.
    if (isNativeEngineAvailable()) {
      try { return await nativeAnalyze(fen, opts); } catch { /* fall back to WASM */ }
    }
    // 3) Stockfish in the WebView (always present; the fallback for builds without the native module).
    if (!available) throw new Error('engine unavailable');
    return runWasm(fen, opts);
  }, [available, runWasm]);

  const stop = useCallback(() => {
    // Settle the awaited promise (with whatever partial lines we have) so it doesn't hang, then
    // halt the worker. The consumer that navigated away ignores the resolved result via its own
    // `cancelled` flag; the engine goes idle instead of grinding on for a screen that's gone.
    const p = pending.current;
    if (p) { pending.current = null; finish(p); }
    haltWorker();
    if (isNativeEngineAvailable()) nativeStop();
  }, [finish, haltWorker]);

  // Warm the native engine once at startup (loads the NNUE network ~a few seconds) so the user's first
  // real analysis isn't slow. No-op when the native module isn't linked (falls back to WASM).
  useEffect(() => {
    if (!isNativeEngineAvailable()) return;
    // Defer the NNUE warmup so the search doesn't fight launch/onboarding rendering for the CPU — a
    // multi-thread search during first paint is felt as launch jank + heat. 1.5s in, the UI has settled.
    const id = setTimeout(nativeWarmup, 1500);
    return () => clearTimeout(id);
  }, []);

  const value = useMemo<EngineCtx>(() => ({ ready, available, analyze, stop }), [ready, available, analyze, stop]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* The WASM Stockfish WebView is ONLY the fallback for builds without the native module (Expo
          Go / un-linked). On a native build it's never used by analyze(), so mounting it would just
          spin up a second engine + WebView process and fetch ~200KB from a CDN on every cold start —
          dead weight that raises the OOM floor. isNativeEngineAvailable() is a static NativeModule
          check (stable for the process), so gating the mount here is safe. */}
      {!isNativeEngineAvailable() && (
        <View style={{ width: 0, height: 0, position: 'absolute', opacity: 0 }} pointerEvents="none">
          <WebView
            ref={webRef}
            source={{ html: HTML }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            onMessage={onMessage}
            // keep the JS context alive in background
            androidLayerType="software"
          />
        </View>
      )}
    </Ctx.Provider>
  );
}
