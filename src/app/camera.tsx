// Camera — live preview, capture or pick from gallery, then ALWAYS hand off to the crop screen
// (drag the 4 corners + preview) before recognition. One uniform flow for both scan types and
// both sources; recognition happens in lib/scanFlow via the crop screen.

import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { router, useLocalSearchParams, Redirect } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';

import { Icon } from '@/components/Icon';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { processScan } from '@/lib/scanFlow';
import { clearScan } from '@/lib/scanStore';
import type { ScanStage } from '@/lib/recognition';
import { useApp } from '@/lib/AppContext';
import { C } from '@/constants/colors';

// Cap the captured/picked image to a sane longest-side BEFORE it reaches the crop screen. A raw
// 12MP capture (≈4000px) decodes to a ~48MB bitmap; the crop screen mounts it (backdrop + loupe)
// and the warp re-decodes it — a repeated memory spike that OOM-crashes low-RAM devices. Sheets
// keep more pixels (handwriting OCR), boards need less (the warp downsamples to 1600 anyway).
// On any failure we fall back to the original uri so a downscale hiccup never blocks a scan.
async function prepareForCrop(uri: string, w?: number, h?: number, isSheet?: boolean) {
  const max = isSheet ? 2400 : 2000;
  const longest = Math.max(w ?? 0, h ?? 0);
  if (!longest || longest <= max) return { uri, width: w, height: h };
  try {
    const landscape = (w ?? 0) >= (h ?? 0);
    const out = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: landscape ? { width: max } : { height: max } }],
      { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG },
    );
    // The full-res original (a ~12MP capture) is no longer referenced once we have the downscaled
    // copy — drop it so originals don't accumulate in the cache across scans. Best-effort, and only
    // for our own cache files (never a gallery asset reference).
    if (uri.startsWith('file:')) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    return { uri: out.uri, width: out.width, height: out.height };
  } catch {
    return { uri, width: w, height: h };
  }
}

function CornerFrame() {
  const corner = 'absolute w-7 h-7 border-white/90';
  return (
    <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
      <View className="w-[78%] aspect-square relative">
        <View className={corner + ' top-0 left-0 border-t-[3px] border-l-[3px] rounded-tl-md'} />
        <View className={corner + ' top-0 right-0 border-t-[3px] border-r-[3px] rounded-tr-md'} />
        <View className={corner + ' bottom-0 left-0 border-b-[3px] border-l-[3px] rounded-bl-md'} />
        <View className={corner + ' bottom-0 right-0 border-b-[3px] border-r-[3px] rounded-br-md'} />
      </View>
    </View>
  );
}

export default function Camera() {
  const { mode, append, live } = useLocalSearchParams<{ mode?: string; append?: string; live?: string }>();
  const { t, entitled } = useApp();
  const isSheet = mode === 'sheet';
  const isAppend = append === '1'; // scanning another page to merge into the current game
  const isLive = live === '1';     // recording a move in a live OTB game
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<ScanStage>('prepare');
  // Release the native camera capture session whenever this screen is covered (e.g. the multi-page
  // score-sheet flow stacks camera→confirm→camera). Without this, each stacked camera keeps a live
  // preview surface resident — a per-page memory leak. `active` pauses the session when unfocused.
  const focused = useIsFocused();

  // Camera captures (physical boards, perspective) route through the crop screen. Same for photos
  // that came from a real camera. Screenshots / digital diagrams are already flat 2D — they need
  // no perspective warp, so they skip crop and recognize directly (matches how rivals scan a
  // shared screenshot in one tap, and avoids warping a clean board).
  function toCrop(uri: string, w?: number, h?: number) {
    router.push({
      pathname: '/crop',
      params: { uri, mode: isSheet ? 'sheet' : 'position', w: String(w ?? 0), h: String(h ?? 0), append: isAppend ? '1' : '0', live: isLive ? '1' : '0' },
    });
  }

  async function recognizeDirect(uri: string) {
    if (busy) return;
    setBusy(true);
    setStage('prepare');
    try {
      await processScan(uri, isSheet, setStage, isAppend);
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
      Alert.alert(
        quota ? t('cam.quotaTitle') : t('cam.errTitle'),
        quota ? t('cam.quotaBody') : t(isSheet ? 'cam.errSheetBody' : 'cam.errBody'),
        [{ text: t('common.ok') }],
      );
    }
  }

  async function capture() {
    if (busy) return;
    setBusy(true);
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 1 });
      if (photo?.uri) {
        const sized = await prepareForCrop(photo.uri, photo.width, photo.height, isSheet);
        toCrop(sized.uri, sized.width, sized.height);
      }
    } catch (e) {
      // Camera busy / interrupted (a call) / low memory: surface a retry instead of a silent no-op.
      console.warn('[camera] capture failed:', String(e));
      Alert.alert(t('cam.errTitle'), t('cam.errBody'), [{ text: t('common.ok') }]);
    } finally {
      setBusy(false);
    }
  }

  async function pickGallery() {
    if (busy) return;
    let res: ImagePicker.ImagePickerResult;
    try {
      res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1, exif: true });
    } catch (e) {
      // Picker rejected (permission revoked mid-flight / provider error): show an error, not nothing.
      console.warn('[camera] gallery pick failed:', String(e));
      Alert.alert(t('cam.errTitle'), t('cam.errBody'), [{ text: t('common.ok') }]);
      return;
    }
    if (res.canceled) return;
    const a = res.assets[0];
    if (!a?.uri) return;
    // No camera maker in EXIF → a screenshot / downloaded diagram (flat 2D): skip crop+warp.
    // Position only: a clean digital board diagram needs no cropping. NOT for score sheets — those are
    // always photos of paper (EXIF can be stripped by sharing/editing), so they must go through crop
    // to frame the sheet, or the OCR reads a tiny/skewed sheet and fails. Live always crops a board.
    const isScreenshot = !isLive && !isSheet && !(a.exif?.Make || a.exif?.LensMake);
    if (isScreenshot) {
      // Screenshots skip crop; recognizeDirect manages its own busy + spinner, then replaces this screen.
      recognizeDirect(a.uri);
      return;
    }
    // Photo path: show the prepare spinner (and cover the controls) while we downscale, then push crop.
    // Mirror capture() — reset busy in finally so backing out of crop never leaves a frozen camera.
    setBusy(true);
    setStage('prepare');
    try {
      const sized = await prepareForCrop(a.uri, a.width, a.height, isSheet);
      toCrop(sized.uri, sized.width, sized.height);
    } finally {
      setBusy(false);
    }
  }

  // Scanning is a Pro feature (every scan is a paid API call). Gate the whole camera centrally so it's
  // closed for ALL entry points — Home tiles, Saved "Scan now", Review "New scan", multi-page "Add
  // page" — not just the Home tiles. entitled is loaded before any screen renders (AppContext.ready).
  if (!entitled) return <Redirect href={{ pathname: '/onboarding/paywall', params: { gate: '1' } }} />;

  // permission states
  if (!permission) {
    return <View className="flex-1 bg-[#0c0d0f] items-center justify-center"><ActivityIndicator color="#fff" /></View>;
  }
  if (!permission.granted) {
    return (
      <View className="flex-1 bg-[#0c0d0f] items-center justify-center px-8" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Icon name="camera" size={40} color="#fff" />
        <Text className="text-white text-[17px] font-semibold mt-4 text-center">{t('cam.permTitle')}</Text>
        <Text className="text-white/60 text-[14px] mt-2 text-center">{t('cam.permBody')}</Text>
        <View className="h-5" />
        {permission.canAskAgain ? (
          <PrimaryButton onPress={requestPermission}>{t('cam.allow')}</PrimaryButton>
        ) : (
          <PrimaryButton onPress={() => Linking.openSettings()}>{t('cam.openSettings')}</PrimaryButton>
        )}
        <Pressable onPress={() => router.back()} className="mt-3 h-11 px-6 items-center justify-center">
          <Text className="text-white/70 text-[15px]">{t('cam.useGallery')}</Text>
        </Pressable>
        <Pressable onPress={pickGallery} className="mt-1 h-11 px-6 items-center justify-center">
          <Text className="text-sage text-[15px] font-semibold">{t('cam.pickPhoto')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#0c0d0f]">
      <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" active={focused} />
      <View className="absolute inset-0">
        <CornerFrame />

        {/* top bar */}
        <View className="flex-row items-center justify-between px-3" style={{ paddingTop: insets.top + 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.back')} onPress={() => router.back()} className="w-11 h-11 rounded-full items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
            <Icon name="x" size={20} color="#fff" />
          </Pressable>
          <View className="px-4 py-2 rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <Text className="text-white text-[14px] font-medium">
              {isSheet ? t('cam.frameSheet') : t('cam.frameBoard')}
            </Text>
          </View>
          <View className="w-11" />
        </View>

        {/* reliability tip — physical photos are best straight-down; screenshots are most accurate */}
        <View className="items-center px-6 mt-2.5">
          <Text className="text-white/85 text-[12.5px] text-center px-3 py-1.5 rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            {isSheet ? t('cam.tipSheet') : t('cam.tipBoard')}
          </Text>
        </View>

        {/* bottom controls */}
        <View className="absolute left-0 right-0 flex-row items-center justify-around px-8" style={{ bottom: insets.bottom + 20 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('cam.pickPhoto')} onPress={pickGallery} className="w-12 h-12 rounded-full items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <Icon name="image" size={22} color="#fff" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('cam.capture')} onPress={capture} className="w-[76px] h-[76px] rounded-full bg-white items-center justify-center active:opacity-80">
            <View className="w-[62px] h-[62px] rounded-full bg-white items-center justify-center" style={{ borderWidth: 3, borderColor: '#0c0d0f' }}>
              <Icon name="camera" size={26} strokeWidth={1.75} color="#0c0d0f" />
            </View>
          </Pressable>
          <View className="w-12" />
        </View>
      </View>

      {busy && (
        <View className="absolute inset-0 items-center justify-center" style={{ backgroundColor: 'rgba(8,9,11,0.7)' }}>
          <ActivityIndicator color={C.sage} size="large" />
          <Text className="text-white text-[15px] font-medium mt-3">
            {stage === 'read' ? t('cam.recognizing') : t('crop.preparing')}
          </Text>
        </View>
      )}
    </View>
  );
}
