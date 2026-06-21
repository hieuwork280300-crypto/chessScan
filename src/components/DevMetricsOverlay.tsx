// DevMetricsOverlay — a tiny floating HUD (DEV builds only) to diagnose heat: engine search activity
// (the app's main CPU/heat source) and RAM. Tap to collapse to a dot. Mounted from _layout behind a
// `__DEV__` gate, so it ships in NO production build. Deliberately does NO continuous work itself (no
// FPS rAF loop) — a heat probe must not add heat; it only samples on a 700ms timer.
//
// • eng A · T · Lms  → A = searches in flight (🔥 when >0), T = searches this session, L = last search ms
// • ram U/Total MB   → resident memory (needs react-native-device-info linked into a dev/prod BUILD;
//                       shows n/a in Expo Go or before the next native rebuild)

import { useEffect, useState } from 'react';
import { NativeModules, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engineMetrics } from '@/lib/engine/metrics';

const MB = (bytes: number) => (bytes / 1048576).toFixed(0);

// react-native-device-info builds a `new NativeEventEmitter(NativeModules.RNDeviceInfo)` at MODULE
// LOAD — which throws the instant you import it when its native module isn't linked (Expo Go, or a
// dev build made before the package was added). That import-time throw tears the whole tree down. So
// detect the native module first, and only `require()` the library when it's actually present.
const RAM_OK = !!(NativeModules as Record<string, unknown>).RNDeviceInfo;
type DeviceMem = { getUsedMemory: () => Promise<number>; getTotalMemory: () => Promise<number> };
let DeviceInfo: DeviceMem | null = null;
if (__DEV__ && RAM_OK) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  try { DeviceInfo = require('react-native-device-info').default as DeviceMem; } catch { DeviceInfo = null; }
}

export function DevMetricsOverlay() {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(true);
  const [eng, setEng] = useState({ active: 0, total: 0, lastMs: 0 });
  const [ram, setRam] = useState<number | null>(null);
  const [totalRam, setTotalRam] = useState<number | null>(null);

  // NOTE: no FPS counter on purpose. A requestAnimationFrame loop (the usual way to measure FPS) keeps
  // the JS thread waking every frame, so it NEVER idles — the measuring tool would itself add the heat
  // we're hunting. Engine activity below is the real heat signal; read FPS from Xcode's gauges instead.

  // Poll the engine counters (always) + resident memory (only when device-info's native module is
  // linked — RAM_OK). Each device-info call is also wrapped in try/catch as a belt-and-suspenders.
  useEffect(() => {
    let alive = true;
    const di = DeviceInfo; // const so the null-check below narrows it inside the interval closure
    if (di) {
      try { di.getTotalMemory().then((v) => { if (alive && v > 0) setTotalRam(v); }).catch(() => {}); } catch { /* ignore */ }
    }
    const id = setInterval(() => {
      if (!alive) return;
      setEng({ active: engineMetrics.active, total: engineMetrics.total, lastMs: engineMetrics.lastMs });
      if (!di) return;
      try { di.getUsedMemory().then((u) => { if (alive) setRam(u > 0 ? u : null); }).catch(() => {}); } catch { /* ignore */ }
    }, 700);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const hot = eng.active > 0;
  const accent = hot ? '#ffb454' : '#7CFC9A';
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 4, right: 8, zIndex: 9999 }}>
      <Pressable onPress={() => setOpen((o) => !o)} style={{ backgroundColor: 'rgba(0,0,0,0.78)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6 }}>
        {open ? (
          <View style={{ gap: 2 }}>
            <Text style={{ color: accent, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {hot ? '🔥' : '·'} eng {eng.active} · {eng.total} · {eng.lastMs}ms
            </Text>
            <Text style={{ color: '#cfd3d8', fontSize: 11, fontVariant: ['tabular-nums'] }}>
              ram {!RAM_OK ? 'n/a (rebuild)' : ram != null ? `${MB(ram)}${totalRam ? '/' + MB(totalRam) : ''} MB` : '…'}
            </Text>
          </View>
        ) : (
          <Text style={{ color: accent, fontSize: 12, fontWeight: '700' }}>{hot ? '🔥' : '·'}{eng.active}</Text>
        )}
      </Pressable>
    </View>
  );
}
