// Crop — drag the four board corners, then perspective-correct the quadrilateral before
// recognition. Physical boards are usually trapezoids in photos; sending that trapezoid directly
// to vision models makes square assignment much less reliable.

import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, PanResponder, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import Svg, { Path, Polygon } from 'react-native-svg';

import { Icon } from '@/components/Icon';
import {
  PerspectiveWarp,
  type PerspectiveWarpHandle,
  type WarpPoint,
  type WarpQuad,
} from '@/components/PerspectiveWarp';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { processScan, processLiveScan } from '@/lib/scanFlow';
import { clearScan } from '@/lib/scanStore';
import type { ScanStage } from '@/lib/recognition';
import { useApp } from '@/lib/AppContext';
import { C } from '@/constants/colors';

const HANDLE = 30;  // touch target for a corner
const MIN = 44;     // keep each handle in its corner quadrant
// Below this variance-of-Laplacian focus score the de-warped image is too blurry to read well.
// Conservative on purpose (only catches clearly-bad frames); calibrate against an eval set later.
const MIN_SHARPNESS = 40;

export default function Crop() {
  const params = useLocalSearchParams<{ uri: string; mode?: string; w?: string; h?: string; append?: string; live?: string }>();
  const uri = params.uri;
  const isSheet = params.mode === 'sheet';
  const isAppend = params.append === '1';
  const isLive = params.live === '1';
  const { t } = useApp();
  const insets = useSafeAreaInsets();

  // Natural image pixels (from the picker; fall back to Image.getSize).
  const [nat, setNat] = useState({ w: Number(params.w) || 0, h: Number(params.h) || 0 });
  useEffect(() => {
    if ((!nat.w || !nat.h) && uri) Image.getSize(uri, (w, h) => setNat({ w, h }), () => {});
  }, [uri, nat.w, nat.h]);

  // A downscaled copy used ONLY for what's drawn on screen (the backdrop image + the 2.6x
  // magnifier loupe). The full-res `uri` is kept for the warp / recognition. Decoding the original
  // photo (often 12MP ≈ 48MB per bitmap) twice for display is what made dragging lag and could
  // OOM-crash the app on big captures. Falls back to the original until the resize finishes.
  const [previewUri, setPreviewUri] = useState(uri);
  // The downscaled display copy is a cache-dir temp; track it so we can delete it on unmount instead
  // of leaving a JPEG behind in the cache after every scan.
  const previewTempRef = useRef<string | null>(null);
  useEffect(() => {
    if (!nat.w || nat.w <= 1500) { setPreviewUri(uri); return; }
    let alive = true;
    (async () => {
      try {
        const out = await ImageManipulator.manipulateAsync(
          uri,
          [{ resize: { width: 1400 } }],
          { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
        );
        if (alive) { previewTempRef.current = out.uri; setPreviewUri(out.uri); }
        else FileSystem.deleteAsync(out.uri, { idempotent: true }).catch(() => {});
      } catch { /* keep the original uri if the downscale fails */ }
    })();
    return () => { alive = false; };
  }, [uri, nat.w]);
  // Best-effort: drop the downscaled preview temp when leaving the screen (display-only — the warp /
  // recognition use the full-res `uri`, never this).
  useEffect(() => () => {
    const tmp = previewTempRef.current;
    if (tmp) FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
  }, []);

  // Where the contained image actually draws inside the measured box.
  const [box, setBox] = useState({ w: 0, h: 0 });
  const disp = useMemo(() => {
    if (!box.w || !box.h || !nat.w || !nat.h) return { x: 0, y: 0, w: 0, h: 0 };
    const s = Math.min(box.w / nat.w, box.h / nat.h);
    const dw = nat.w * s, dh = nat.h * s;
    return { x: (box.w - dw) / 2, y: (box.h - dh) / 2, w: dw, h: dh };
  }, [box, nat]);

  // Four independent corners in box coordinates. Unlike the old Rect state, these can describe
  // the trapezoid produced by a camera looking down at the board from an angle.
  const [quad, setQuad] = useState<WarpQuad | null>(null);
  useEffect(() => {
    if (!disp.w || !disp.h) return;
    const inset = Math.min(disp.w, disp.h) * 0.05;
    setQuad({
      tl: { x: disp.x + inset, y: disp.y + inset },
      tr: { x: disp.x + disp.w - inset, y: disp.y + inset },
      br: { x: disp.x + disp.w - inset, y: disp.y + disp.h - inset },
      bl: { x: disp.x + inset, y: disp.y + disp.h - inset },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disp.w, disp.h, disp.x, disp.y]);

  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<ScanStage>('prepare');
  // Corner currently being dragged + its live position — drives the magnifier loupe.
  const [active, setActive] = useState<{ which: keyof WarpQuad; point: WarpPoint } | null>(null);
  const warpRef = useRef<PerspectiveWarpHandle>(null);

  // Refs so the PanResponder closures (created once) read current state.
  const quadRef = useRef<WarpQuad | null>(quad);
  quadRef.current = quad;
  const dispRef = useRef(disp);
  dispRef.current = disp;
  const startRef = useRef<WarpPoint | null>(null);

  function clamp(point: WarpPoint, which: keyof WarpQuad): WarpPoint {
    const d = dispRef.current;
    const centerX = d.x + d.w / 2;
    const centerY = d.y + d.h / 2;
    const left = which === 'tl' || which === 'bl';
    const top = which === 'tl' || which === 'tr';
    return {
      x: Math.max(
        left ? d.x : centerX + MIN / 2,
        Math.min(point.x, left ? centerX - MIN / 2 : d.x + d.w),
      ),
      y: Math.max(
        top ? d.y : centerY + MIN / 2,
        Math.min(point.y, top ? centerY - MIN / 2 : d.y + d.h),
      ),
    };
  }

  function corner(which: keyof WarpQuad) {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const current = quadRef.current?.[which];
        startRef.current = current ? { ...current } : null;
        if (current) setActive({ which, point: { ...current } });
      },
      onPanResponderMove: (_e, g) => {
        const s = startRef.current;
        if (!s) return;
        const next = clamp({ x: s.x + g.dx, y: s.y + g.dy }, which);
        setQuad((current) => (current ? { ...current, [which]: next } : current));
        setActive({ which, point: next });
      },
      onPanResponderRelease: () => setActive(null),
      onPanResponderTerminate: () => setActive(null),
    });
  }
  const tl = useRef(corner('tl')).current;
  const tr = useRef(corner('tr')).current;
  const bl = useRef(corner('bl')).current;
  const br = useRef(corner('br')).current;

  function distance(a: WarpPoint, b: WarpPoint): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function naturalQuad(q: WarpQuad): WarpQuad {
    const scaleX = nat.w / disp.w;
    const scaleY = nat.h / disp.h;
    const convert = (point: WarpPoint): WarpPoint => ({
      x: Math.max(0, Math.min(nat.w, (point.x - disp.x) * scaleX)),
      y: Math.max(0, Math.min(nat.h, (point.y - disp.y) * scaleY)),
    });
    return {
      tl: convert(q.tl),
      tr: convert(q.tr),
      br: convert(q.br),
      bl: convert(q.bl),
    };
  }

  async function fallbackRectCrop(q: WarpQuad): Promise<string> {
    const points = Object.values(naturalQuad(q));
    const originX = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x))));
    const originY = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y))));
    const right = Math.min(nat.w, Math.ceil(Math.max(...points.map((p) => p.x))));
    const bottom = Math.min(nat.h, Math.ceil(Math.max(...points.map((p) => p.y))));
    const out = await ImageManipulator.manipulateAsync(
      uri,
      [{ crop: { originX, originY, width: right - originX, height: bottom - originY } }],
      { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG },
    );
    return out.uri;
  }

  // Run recognition on the already-prepared (de-warped/cropped) image. Quota/error surfaced here.
  // preEncoded = the de-warp's own JPEG base64, passed straight through so recognition doesn't
  // re-encode the same pixels a second time (lossy). Absent on the non-warp paths.
  async function recognize(correctedUri: string, preEncoded?: string) {
    setBusy(true);
    try {
      if (isLive) await processLiveScan(correctedUri, setStage, preEncoded);
      else await processScan(correctedUri, isSheet, setStage, isAppend, preEncoded);
    } catch (e) {
      clearScan();
      setBusy(false);
      console.warn('[scan] recognition failed:', String(e)); // surfaces the real cause in the Xcode/Metro console
      const lim = e as { name?: string; canUpgrade?: boolean };
      if (lim?.name === 'ScanLimitError') {
        Alert.alert(
          t('scan.limitTitle'),
          lim.canUpgrade ? t('scan.limitUpgradeBody') : t('scan.limitBody'),
          lim.canUpgrade
            ? [{ text: t('scan.upgrade'), onPress: () => router.push({ pathname: '/onboarding/paywall', params: { gate: '1' } }) }, { text: t('common.ok'), style: 'cancel' }]
            : [{ text: t('common.ok') }],
        );
        return;
      }
      const quota = /429|quota|exhausted/i.test(String(e));
      const liveMiss = isLive && /move not recognized/.test(String(e));
      Alert.alert(
        quota ? t('cam.quotaTitle') : liveMiss ? t('live.missTitle') : t('cam.errTitle'),
        quota ? t('cam.quotaBody') : liveMiss ? t('live.missBody') : t(isSheet ? 'cam.errSheetBody' : 'cam.errBody'),
        [{ text: t('common.ok') }],
      );
    }
  }

  async function analyze() {
    if (!quad || busy || !disp.w || !nat.w || !nat.h) return;
    setBusy(true);
    setStage('prepare');

    let correctedUri: string;
    let warpedBase64: string | undefined; // the de-warp's JPEG, reused by recognition (no re-encode)
    let sharpness = Infinity; // fallback (non-warp) path skips the blur gate
    try {
      const width = (distance(quad.tl, quad.tr) + distance(quad.bl, quad.br)) / 2;
      const height = (distance(quad.tl, quad.bl) + distance(quad.tr, quad.br)) / 2;
      const maxOutput = isSheet ? 1400 : 1600;
      const ratio = isSheet ? Math.max(0.45, Math.min(2.2, width / height)) : 1;
      const outputWidth = ratio >= 1 ? maxOutput : Math.round(maxOutput * ratio);
      const outputHeight = ratio >= 1 ? Math.round(maxOutput / ratio) : maxOutput;
      try {
        if (!warpRef.current) throw new Error('Perspective corrector unavailable');
        const warped = await warpRef.current.warp({
          uri,
          naturalWidth: nat.w,
          naturalHeight: nat.h,
          quad: naturalQuad(quad),
          outputWidth,
          outputHeight,
          // Preserve a little area outside the board so tall edge pieces are not clipped.
          padding: isSheet ? 0.015 : 0.06,
        });
        correctedUri = warped.uri;
        sharpness = warped.sharpness;
        warpedBase64 = warped.base64;
      } catch {
        correctedUri = await fallbackRectCrop(quad);
      }
    } catch {
      setBusy(false);
      Alert.alert(t('cam.errTitle'), t(isSheet ? 'cam.errSheetBody' : 'cam.errBody'), [{ text: t('common.ok') }]);
      return;
    }

    // Quality gate: a very low focus score = blurry photo or an over-stretched (too-small) crop —
    // a model call would just return garbage. Offer to retake, but let the user override.
    if (sharpness < MIN_SHARPNESS) {
      setBusy(false);
      Alert.alert(t('crop.blurTitle'), t('crop.blurBody'), [
        { text: t('crop.retake'), style: 'cancel' },
        { text: t('crop.analyzeAnyway'), onPress: () => recognize(correctedUri, warpedBase64) },
      ]);
      return;
    }
    await recognize(correctedUri, warpedBase64);
  }

  const handle = (key: string, panHandlers: object, cx: number, cy: number) => (
    <View
      key={key}
      {...panHandlers}
      style={{ position: 'absolute', left: cx - HANDLE / 2, top: cy - HANDLE / 2, width: HANDLE, height: HANDLE, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: C.sage, borderWidth: 2, borderColor: '#fff' }} />
    </View>
  );

  const polygon = quad
    ? `${quad.tl.x},${quad.tl.y} ${quad.tr.x},${quad.tr.y} ${quad.br.x},${quad.br.y} ${quad.bl.x},${quad.bl.y}`
    : '';
  const mask = quad
    ? `M0 0 H${box.w} V${box.h} H0 Z M${quad.tl.x} ${quad.tl.y} L${quad.tr.x} ${quad.tr.y} L${quad.br.x} ${quad.br.y} L${quad.bl.x} ${quad.bl.y} Z`
    : '';

  return (
    <View style={{ flex: 1, backgroundColor: '#0c0d0f', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View className="flex-row items-center justify-between px-3 py-2">
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.back')} onPress={() => router.back()} className="w-11 h-11 rounded-full items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>
          <Icon name="x" size={20} color="#fff" />
        </Pressable>
        <Text className="text-white text-[15px] font-semibold">{t(isSheet ? 'crop.titleSheet' : 'crop.title')}</Text>
        <Pressable onPress={() => { if (!busy) recognize(uri); }} hitSlop={8} className="h-11 px-2 items-center justify-center">
          <Text className="text-sage text-[14px] font-semibold">{t('crop.whole')}</Text>
        </Pressable>
      </View>

      <View style={{ flex: 1 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {!!previewUri && (
          <Image source={{ uri: previewUri }} resizeMode="contain" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
        )}
        {quad && (
          <>
            <Svg pointerEvents="none" width={box.w} height={box.h} style={{ position: 'absolute', inset: 0 }}>
              <Path d={mask} fill="rgba(0,0,0,0.55)" fillRule="evenodd" />
              <Polygon points={polygon} fill="none" stroke={C.sage} strokeWidth={2} />
            </Svg>
            {handle('tl', tl.panHandlers, quad.tl.x, quad.tl.y)}
            {handle('tr', tr.panHandlers, quad.tr.x, quad.tr.y)}
            {handle('bl', bl.panHandlers, quad.bl.x, quad.bl.y)}
            {handle('br', br.panHandlers, quad.br.x, quad.br.y)}
            {active && (() => {
              const L = 124, Z = 2.6, p = active.point;
              let lt = p.y - L - 28;
              if (lt < 4) lt = Math.min(p.y + 28, box.h - L - 4);
              const ll = Math.max(4, Math.min(p.x - L / 2, box.w - L - 4));
              const ox = L / 2 - (p.x - disp.x) * Z;
              const oy = L / 2 - (p.y - disp.y) * Z;
              return (
                <View pointerEvents="none" style={{ position: 'absolute', left: ll, top: lt, width: L, height: L, borderRadius: L / 2, overflow: 'hidden', borderWidth: 2, borderColor: '#fff', backgroundColor: '#0c0d0f' }}>
                  <Image source={{ uri: previewUri }} resizeMode="stretch" style={{ position: 'absolute', left: ox, top: oy, width: disp.w * Z, height: disp.h * Z }} />
                  <View style={{ position: 'absolute', left: L / 2 - 0.5, top: 0, width: 1, height: L, backgroundColor: 'rgba(255,255,255,0.55)' }} />
                  <View style={{ position: 'absolute', top: L / 2 - 0.5, left: 0, height: 1, width: L, backgroundColor: 'rgba(255,255,255,0.55)' }} />
                  <View style={{ position: 'absolute', left: L / 2 - 7, top: L / 2 - 7, width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: C.sage }} />
                </View>
              );
            })()}
          </>
        )}
      </View>

      <View className="px-6 pt-2">
        <Text className="text-center text-white/60 text-[12.5px] mb-2">{t(isSheet ? 'crop.hintSheet' : 'crop.hint')}</Text>
        <PrimaryButton onPress={analyze} icon="search">{t('crop.analyze')}</PrimaryButton>
      </View>

      {busy && (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,9,11,0.72)' }}>
          <ActivityIndicator color={C.sage} size="large" />
          <Text className="text-white text-[15px] font-medium mt-3">
            {stage === 'read' ? t('cam.recognizing') : t('crop.preparing')}
          </Text>
        </View>
      )}
      <PerspectiveWarp ref={warpRef} />
    </View>
  );
}
