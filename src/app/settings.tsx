// Settings — profile (name + default color), preferences (dark/sound/language) and the subscription
// entry. NO auth: the app has no login, only the Pro upgrade — so there is no Account section. Every
// row is fully wired: name opens an edit sheet, color/language are inline segmented controls, and the
// subscription row opens the dedicated /subscription hub.

import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';

import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { Segmented } from '@/components/ui/Segmented';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { scanUsageSummary } from '@/lib/scanLimit';
import { subscriptionDaysLeft, currentPlanTitleKey } from '@/lib/purchases';
import { C, sub } from '@/constants/colors';
import { upperCls } from '@/lib/i18n';
import { SUPPORT_EMAIL } from '@/constants/links';
import type { Lang } from '@/types/chess';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { lang } = useApp();
  return (
    <View className="mt-6">
      <Text className={'px-5 pb-2 text-[12px] font-semibold tracking-wide text-sub dark:text-sub-d ' + upperCls(lang)}>{title}</Text>
      <View className="mx-4 rounded-2xl bg-card dark:bg-card-d border border-line dark:border-line-d overflow-hidden">
        {children}
      </View>
    </View>
  );
}

// One row. `control` is an inline control (Switch/Segmented); `onPress` makes the whole row tappable
// and adds a chevron. A row has at most one of {control, onPress}. Control rows render as a plain View
// (NOT a disabled Pressable) so the control owns the touch — a wrapping Pressable, even disabled, joins
// the touch-responder negotiation and makes the Switch feel laggy / steal taps near the edge.
function Row({ label, value, control, onPress, last }: {
  label: string; value?: string; control?: React.ReactNode; onPress?: () => void; last?: boolean;
}) {
  const { dark } = useApp();
  const cls = 'flex-row items-center px-4 min-h-[52px] ' + (last ? '' : 'border-b border-line dark:border-line-d');
  const content = (
    <>
      <Text className="flex-1 text-[16px] text-ink dark:text-ink-d">{label}</Text>
      {control}
      {value != null && <Text className="text-[15px] text-sub dark:text-sub-d ml-2">{value}</Text>}
      {onPress && <Icon name="chevronRight" size={18} color={sub(dark)} />}
    </>
  );
  if (!onPress) return <View className={cls}>{content}</View>;
  return (
    <Pressable onPress={onPress} className={cls + ' active:bg-black/5 dark:active:bg-white/5'}>
      {content}
    </Pressable>
  );
}

// Daily scan-usage meter for the Subscription section: a progress bar of today's scans against the
// plan's allowance + when it resets (the count is keyed to the local calendar day → next midnight).
function ScanUsageMeter() {
  const { t } = useApp();
  const [u, setU] = useState<{ used: number; limit: number; left: number; resetsInMs: number } | null>(null);
  const [subDays, setSubDays] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      scanUsageSummary().then((s) => { if (active) setU(s); }).catch(() => {});
      subscriptionDaysLeft().then((d) => { if (active) setSubDays(d); }).catch(() => {});
      return () => { active = false; };
    }, []),
  );
  if (!u) return null;
  const pct = u.limit > 0 ? Math.min(1, u.used / u.limit) : 0;
  const h = Math.floor(u.resetsInMs / 3_600_000);
  const m = Math.floor((u.resetsInMs % 3_600_000) / 60_000);
  return (
    <View className="px-4 pt-3 pb-3.5">
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-[15px] text-ink dark:text-ink-d">{t('settings.scanUsage')}</Text>
        <Text className="text-[15px] font-semibold text-ink dark:text-ink-d" style={{ fontVariant: ['tabular-nums'] }}>
          {u.used}/{u.limit}
        </Text>
      </View>
      <View className="h-2 rounded-full overflow-hidden bg-line dark:bg-line-d flex-row">
        <View className="bg-sage" style={{ flex: pct }} />
        <View style={{ flex: 1 - pct }} />
      </View>
      <Text className="mt-2 text-[12px] text-sub dark:text-sub-d">{t('settings.scansResetIn', { h, m })}</Text>
      {subDays != null && (
        <Text className="mt-1 text-[12px] text-sub dark:text-sub-d">{t('settings.subDaysLeft', { n: subDays })}</Text>
      )}
    </View>
  );
}

export default function Settings() {
  const { t, dark, toggleDark, soundOn, toggleSound, lang, setLang, profile, setProfile, entitled, toast } = useApp();
  const insets = useSafeAreaInsets();
  const [editName, setEditName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  // The user's ACTUAL plan name (Casual / Pro / Yearly) for the "My Plan" row — not a generic "Pro".
  const [planKey, setPlanKey] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      currentPlanTitleKey().then((k) => { if (active) setPlanKey(k); }).catch(() => {});
      return () => { active = false; };
    }, []),
  );

  function openNameEditor() { setNameDraft(profile.displayName); setEditName(true); }
  function commitName() { setProfile({ displayName: nameDraft.trim() }); setEditName(false); }

  // Open the mail composer. On a device with no mail client (e.g. the iOS Simulator) openURL rejects —
  // catch it and copy the address instead, so tapping Contact never throws an uncaught rejection.
  async function contact() {
    const url = `mailto:${SUPPORT_EMAIL}`;
    try {
      if (await Linking.canOpenURL(url)) { await Linking.openURL(url); return; }
      throw new Error('no mail client');
    } catch {
      await Clipboard.setStringAsync(SUPPORT_EMAIL).catch(() => {});
      toast(t('settings.emailCopied'));
    }
  }

  return (
    <Screen>
      <View className="flex-row items-center px-3 pb-1">
        <IconButton name="chevronLeft" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        <Text className="text-[20px] font-bold text-ink dark:text-ink-d ml-1">{t('settings.title')}</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="pb-10">
        <Section title={t('settings.profile')}>
          <Row label={t('settings.displayName')} value={profile.displayName || t('settings.notSet')} onPress={openNameEditor} last />
        </Section>

        <Section title={t('settings.preferences')}>
          <Row label={t('settings.darkMode')}
            control={<Switch value={dark} onValueChange={toggleDark} trackColor={{ true: C.sage, false: '#cfcabf' }} style={{ alignSelf: 'center' }} />} />
          <Row label={t('settings.sound')}
            control={<Switch value={soundOn} onValueChange={toggleSound} trackColor={{ true: C.sage, false: '#cfcabf' }} style={{ alignSelf: 'center' }} />} />
          <Row label={t('settings.language')} last
            control={
              <View style={{ width: 132 }}>
                <Segmented<Lang>
                  size="sm"
                  value={lang}
                  onChange={setLang}
                  options={[{ value: 'en', label: 'EN' }, { value: 'vi', label: 'VI' }]}
                />
              </View>
            } />
        </Section>

        <Section title={t('settings.subscription')}>
          <Row label={t('sub.title')} value={entitled ? t(planKey ?? 'settings.pro') : t('settings.free')}
            onPress={() => router.push('/subscription')} last={!entitled} />
          {entitled && <ScanUsageMeter />}
        </Section>

        <Section title={t('settings.about')}>
          <Row label={t('settings.version')} value="1.0.0" />
          <Row label={t('settings.terms')} onPress={() => router.push('/legal/terms')} />
          <Row label={t('settings.privacy')} onPress={() => router.push('/legal/privacy')} />
          <Row label={t('settings.contact')} onPress={contact} />
          <Row label={t('settings.credits')} value={t('settings.creditsValue')} last />
        </Section>
      </ScrollView>

      {/* edit display-name bottom sheet */}
      <Modal visible={editName} transparent animationType="slide" onRequestClose={() => setEditName(false)}>
        <Pressable className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={() => setEditName(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Pressable
              className="rounded-t-[22px] bg-bg dark:bg-bg-d border-t border-line dark:border-line-d px-5 pt-3"
              style={{ paddingBottom: insets.bottom + 16 }}
              onPress={() => {}}>
              <View className="w-9 h-1 rounded-full bg-[#D8CFC0] dark:bg-[#33373c] self-center mb-4" />
              <Text className="text-[13px] font-semibold text-sub dark:text-sub-d">{t('settings.editName')}</Text>
              <TextInput
                autoFocus value={nameDraft} onChangeText={setNameDraft}
                onSubmitEditing={commitName} returnKeyType="done"
                placeholder={t('settings.namePlaceholder')}
                placeholderTextColor={dark ? '#5d6065' : '#B7AE9D'}
                className="w-full mt-2 h-12 px-4 rounded-xl bg-card dark:bg-card-d border border-[#E5E0D5] dark:border-line-d text-[16px] text-ink dark:text-ink-d"
              />
              <Pressable onPress={commitName} className="w-full mt-3 h-12 rounded-2xl bg-sage items-center justify-center active:opacity-90">
                <Text className="text-white text-[16px] font-semibold">{t('settings.done')}</Text>
              </Pressable>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </Screen>
  );
}
