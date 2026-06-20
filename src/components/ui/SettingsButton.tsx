// SettingsButton — gear that routes to Settings.

import { router } from 'expo-router';
import { IconButton } from '@/components/ui/IconButton';
import { useApp } from '@/lib/AppContext';

export function SettingsButton() {
  const { t } = useApp();
  return <IconButton name="settings" label={t('settings.title')} onPress={() => router.push('/settings')} />;
}
