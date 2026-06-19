import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

export interface WarpPoint {
  x: number;
  y: number;
}

export interface WarpQuad {
  tl: WarpPoint;
  tr: WarpPoint;
  br: WarpPoint;
  bl: WarpPoint;
}

interface WarpRequest {
  uri: string;
  naturalWidth: number;
  naturalHeight: number;
  quad: WarpQuad;
  outputWidth: number;
  outputHeight: number;
  padding?: number;
}

export interface WarpResult {
  uri: string;
  sharpness: number; // variance-of-Laplacian focus score of the de-warped image (higher = sharper)
  base64: string;    // the de-warped JPEG (q0.94) — pass straight to recognition to avoid re-encoding
}

export interface PerspectiveWarpHandle {
  warp: (request: WarpRequest) => Promise<WarpResult>;
}

interface Pending {
  resolve: (result: WarpResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WarpMessage {
  id?: string;
  base64?: string;
  sharpness?: number;
  error?: string;
}

const HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body>
<canvas id="src"></canvas><canvas id="dst"></canvas>
<script>
function post(value) {
  window.ReactNativeWebView.postMessage(JSON.stringify(value));
}

// Variance of the Laplacian over the de-warped image = a focus/sharpness score. Low = blurry or
// an over-stretched (too-small) source region. Sampled every 2px for speed. Resolution-independent
// enough for a go/no-go gate before we spend a model call on a bad frame.
function sharpness(d, w, h) {
  function gray(xx, yy) { var i = (yy * w + xx) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
  var sum = 0, sumSq = 0, n = 0, step = 2;
  for (var y = step; y < h - step; y += step) {
    for (var x = step; x < w - step; x += step) {
      var lap = 4 * gray(x, y) - gray(x - step, y) - gray(x + step, y) - gray(x, y - step) - gray(x, y + step);
      sum += lap; sumSq += lap * lap; n++;
    }
  }
  if (!n) return 0;
  var mean = sum / n;
  return sumSq / n - mean * mean;
}

function mapFromUnitSquare(q) {
  var p0 = q.tl, p1 = q.tr, p2 = q.br, p3 = q.bl;
  var dx1 = p1.x - p2.x;
  var dx2 = p3.x - p2.x;
  var dx3 = p0.x - p1.x + p2.x - p3.x;
  var dy1 = p1.y - p2.y;
  var dy2 = p3.y - p2.y;
  var dy3 = p0.y - p1.y + p2.y - p3.y;
  var g = 0, h = 0;
  var den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(dx3) > 0.0001 || Math.abs(dy3) > 0.0001) {
    if (Math.abs(den) < 0.000001) throw new Error('Invalid crop shape');
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  return {
    a: p1.x - p0.x + g * p1.x,
    b: p3.x - p0.x + h * p3.x,
    c: p0.x,
    d: p1.y - p0.y + g * p1.y,
    e: p3.y - p0.y + h * p3.y,
    f: p0.y,
    g: g,
    h: h
  };
}

window.__warp = function(req) {
  var img = new Image();
  img.onload = function() {
    try {
      var srcCanvas = document.getElementById('src');
      srcCanvas.width = req.imageWidth;
      srcCanvas.height = req.imageHeight;
      var srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
      srcCtx.drawImage(img, 0, 0);
      var src = srcCtx.getImageData(0, 0, req.imageWidth, req.imageHeight);

      var dstCanvas = document.getElementById('dst');
      dstCanvas.width = req.outputWidth;
      dstCanvas.height = req.outputHeight;
      var dstCtx = dstCanvas.getContext('2d');
      var dst = dstCtx.createImageData(req.outputWidth, req.outputHeight);
      var transform = mapFromUnitSquare(req.quad);
      var padding = req.padding || 0;
      var boardShare = 1 - 2 * padding;
      var sw = req.imageWidth, sh = req.imageHeight;
      var ow = req.outputWidth, oh = req.outputHeight;

      for (var y = 0; y < oh; y++) {
        var v = ((y + 0.5) / oh - padding) / boardShare;
        for (var x = 0; x < ow; x++) {
          var u = ((x + 0.5) / ow - padding) / boardShare;
          var z = transform.g * u + transform.h * v + 1;
          var sx = (transform.a * u + transform.b * v + transform.c) / z;
          var sy = (transform.d * u + transform.e * v + transform.f) / z;
          var di = (y * ow + x) * 4;

          if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
            dst.data[di + 3] = 255;
            continue;
          }

          var x0 = Math.floor(sx), y0 = Math.floor(sy);
          var fx = sx - x0, fy = sy - y0;
          var i00 = (y0 * sw + x0) * 4;
          var i10 = i00 + 4;
          var i01 = i00 + sw * 4;
          var i11 = i01 + 4;
          for (var channel = 0; channel < 3; channel++) {
            var top = src.data[i00 + channel] * (1 - fx) + src.data[i10 + channel] * fx;
            var bottom = src.data[i01 + channel] * (1 - fx) + src.data[i11 + channel] * fx;
            dst.data[di + channel] = top * (1 - fy) + bottom * fy;
          }
          dst.data[di + 3] = 255;
        }
      }

      // Measure focus on the RAW de-warp (before enhancement, so the blur gate stays honest).
      var focus = sharpness(dst.data, ow, oh);

      // Enhance for recognition: a mild contrast S-curve lifts piece-vs-square separation on dim
      // boards, and a soft highlight rolloff tames the specular GLARE that glossy plastic pieces
      // throw (which otherwise blows out into phantom/merged pieces). Applied equally to R,G,B so
      // the white-vs-black piece colour is preserved.
      var C = 1.28, HI = 236;
      for (var p = 0; p < dst.data.length; p += 4) {
        for (var c = 0; c < 3; c++) {
          var val = (dst.data[p + c] - 128) * C + 128;
          if (val > HI) val = HI + (val - HI) * 0.45; // compress specular hotspots, keep matte whites
          dst.data[p + c] = val < 0 ? 0 : (val > 255 ? 255 : val);
        }
      }

      dstCtx.putImageData(dst, 0, 0);
      var base64 = dstCanvas.toDataURL('image/jpeg', 0.94).split(',')[1];
      // Release the large pixel buffers + canvas backing stores now (≈10MB each for src/dst at
      // ~1600²) so a second scan doesn't stack tens of MB of bitmaps in the WebView heap before GC
      // runs — a real OOM/crash risk on low-RAM devices. The next warp() resizes the canvases back.
      src = null; dst = null;
      srcCanvas.width = srcCanvas.height = 0;
      dstCanvas.width = dstCanvas.height = 0;
      post({ id: req.id, base64: base64, sharpness: focus });
    } catch (error) {
      post({ id: req.id, error: String(error && error.message || error) });
    } finally {
      // Free the large canvas backing stores on EVERY path (≈10MB each at ~1600²). The success
      // path already zeroed them above; this also covers an error thrown mid-warp, which would
      // otherwise leave both bitmaps allocated in the WebView heap until GC — an OOM risk that
      // compounds across retries and repeat scans on low-RAM devices.
      try {
        var sc = document.getElementById('src');
        var dc = document.getElementById('dst');
        if (sc) { sc.width = sc.height = 0; }
        if (dc) { dc.width = dc.height = 0; }
      } catch (e) {}
    }
  };
  img.onerror = function() {
    post({ id: req.id, error: 'Could not load image for perspective correction' });
  };
  img.src = 'data:image/jpeg;base64,' + req.base64;
};
post({ ready: true });
</script>
</body>
</html>`;

function scaledQuad(quad: WarpQuad, scaleX: number, scaleY: number): WarpQuad {
  const scale = (point: WarpPoint): WarpPoint => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  });
  return {
    tl: scale(quad.tl),
    tr: scale(quad.tr),
    br: scale(quad.br),
    bl: scale(quad.bl),
  };
}

export const PerspectiveWarp = forwardRef<PerspectiveWarpHandle>(
  function PerspectiveWarp(_props, ref) {
    const webRef = useRef<WebView>(null);
    const ready = useRef(false);
    const pending = useRef(new Map<string, Pending>());

    // On unmount (e.g. user backs out mid-scan), drop any in-flight jobs so their timers and the
    // large-image closures they hold don't leak. We don't reject — the parent screen is unmounting
    // too, so settling would only fire setState on a dead component.
    useEffect(() => {
      const jobs = pending.current;
      return () => {
        jobs.forEach((job) => clearTimeout(job.timer));
        jobs.clear();
      };
    }, []);

    async function waitUntilReady(): Promise<void> {
      for (let attempt = 0; attempt < 80; attempt++) {
        if (ready.current) return;
        await new Promise<void>((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('Perspective corrector did not start');
    }

    useImperativeHandle(ref, () => ({
      async warp(request: WarpRequest): Promise<WarpResult> {
        await waitUntilReady();

        const maxSourceWidth = 1600;
        const actions: ImageManipulator.Action[] = request.naturalWidth > maxSourceWidth
          ? [{ resize: { width: maxSourceWidth } }]
          : [];
        const prepared = await ImageManipulator.manipulateAsync(
          request.uri,
          actions,
          {
            compress: 0.94,
            format: ImageManipulator.SaveFormat.JPEG,
            base64: true,
          },
        );
        if (!prepared.base64) throw new Error('Could not prepare image');
        // The resized source file was only needed for its base64 (used below); drop the on-disk
        // copy so these ~1600px temps don't pile up in the cache across scans. Best-effort.
        FileSystem.deleteAsync(prepared.uri, { idempotent: true }).catch(() => {});

        const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
        const payload = {
          id,
          base64: prepared.base64,
          imageWidth: prepared.width,
          imageHeight: prepared.height,
          quad: scaledQuad(
            request.quad,
            prepared.width / request.naturalWidth,
            prepared.height / request.naturalHeight,
          ),
          outputWidth: request.outputWidth,
          outputHeight: request.outputHeight,
          padding: request.padding ?? 0,
        };

        return new Promise<WarpResult>((resolve, reject) => {
          const timer = setTimeout(() => {
            pending.current.delete(id);
            reject(new Error('Perspective correction timed out'));
          }, 25000);
          pending.current.set(id, { resolve, reject, timer });
          webRef.current?.injectJavaScript(
            `window.__warp(${JSON.stringify(payload)}); true;`,
          );
        });
      },
    }), []);

    async function onMessage(event: WebViewMessageEvent) {
      let message: WarpMessage & { ready?: boolean };
      try {
        message = JSON.parse(event.nativeEvent.data) as WarpMessage & { ready?: boolean };
      } catch {
        return;
      }
      if (message.ready) {
        ready.current = true;
        return;
      }
      if (!message.id) return;
      const job = pending.current.get(message.id);
      if (!job) return;
      clearTimeout(job.timer);
      pending.current.delete(message.id);
      if (message.error || !message.base64) {
        job.reject(new Error(message.error || 'Perspective correction failed'));
        return;
      }
      try {
        const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
        if (!directory) throw new Error('No writable image directory');
        // Drop earlier de-warped files — only the latest is ever needed (it backs the confirm
        // screen's "original" preview), so they would otherwise pile up in the cache. Best-effort.
        try {
          const existing = await FileSystem.readDirectoryAsync(directory);
          await Promise.all(
            existing
              .filter((name) => name.startsWith('chess-scan-warp-') && name.endsWith('.jpg'))
              .map((name) => FileSystem.deleteAsync(directory + name, { idempotent: true })),
          );
        } catch { /* cleanup is best-effort — never block the scan on it */ }
        const uri = `${directory}chess-scan-warp-${message.id}.jpg`;
        await FileSystem.writeAsStringAsync(uri, message.base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        job.resolve({
          uri,
          sharpness: typeof message.sharpness === 'number' ? message.sharpness : 0,
          base64: message.base64,
        });
      } catch (error) {
        job.reject(error instanceof Error ? error : new Error(String(error)));
      }
    }

    return (
      <View
        pointerEvents="none"
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
        <WebView
          ref={webRef}
          source={{ html: HTML }}
          originWhitelist={['*']}
          javaScriptEnabled
          onMessage={onMessage}
          style={{ width: 1, height: 1 }}
        />
      </View>
    );
  },
);
