// Toast — bottom-center pill with a sage check. Driven by AppContext.toastMsg.

import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname } from 'expo-router';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { C } from '@/constants/colors';

export function Toast() {
  const { toastMsg, dismissToast } = useApp();
  const insets = useSafeAreaInsets();
  // A toast belongs to the screen that fired it — clear it on navigation so it doesn't bleed onto
  // the next screen (e.g. an "Exported" toast lingering over the crop/recognizing screen).
  const pathname = usePathname();
  useEffect(() => { dismissToast(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!toastMsg) return null;
  return (
    <View
      pointerEvents="none"
      // Sit ABOVE the bottom action bar (review/play have a ~64px button row): at +24 the toast
      // overlapped the Save/Share/Lichess buttons, hiding them while it showed. +80 clears the bar.
      style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 80, alignItems: 'center' }}>
      <View className="flex-row items-center gap-2 px-4 py-2.5 rounded-full bg-[#1A1A1A] dark:bg-[#33373d]">
        <Icon name="check" size={16} strokeWidth={2} color={C.sage} />
        <Text className="text-white text-[14px] font-medium">{toastMsg}</Text>
      </View>
    </View>
  );
}
