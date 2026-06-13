// Paywall — "Member's Edition": editorial chess-club aesthetic (Fraunces serif headline,
// queen-glyph benefit badges, amber wax-seal on the featured plan, hairline dividers with pips).
// Single-screen — no scrolling. Purchases via lib/purchases (stub in Expo Go). No fabricated
// social proof: only the user's own quiz goal is reflected back.

import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Icon } from '@/components/Icon';
import { C, sub } from '@/constants/colors';
import { useApp } from '@/lib/AppContext';
import type { TFn } from '@/lib/i18n';
import { PLANS, DEFAULT_PLAN_ID, startTrial, restorePurchases, type Plan } from '@/lib/purchases';
import { setOnboardingDone, loadQuiz } from '@/lib/storage';
import { TERMS_URL, PRIVACY_URL } from '@/constants/links';

// Extra tints not in the base palette — kept local since they're only used here.
const SAGE_DEEP = '#46604f';
const SAGE_TINT = 'rgba(92,122,107,0.10)';
const SAGE_TINT_BORDER = 'rgba(92,122,107,0.20)';
const SAGE_TINT_DARK = 'rgba(184,208,194,0.12)';
const SAGE_TINT_DARK_BORDER = 'rgba(184,208,194,0.20)';
const SAGE_ON_DARK = '#b8d0c2';
const AMBER_DEEP = '#A87A26';
const PAPER_EDGE = '#EadFC9';
const LINE_DARK_HAIR = '#3A3D41';

const SERIF = 'Fraunces_700Bold';

// One glyph per benefit row — pulls double duty as a chess motif and a paper-stamped bullet.
const BENEFITS: { key: string; glyph: string }[] = [
  { key: 'pw.benefit1', glyph: '♛' },
  { key: 'pw.benefit2', glyph: '♞' },
  { key: 'pw.benefit3', glyph: '♜' },
  { key: 'pw.benefit4', glyph: '♝' },
];

function Divider({ dark }: { dark: boolean }) {
  const line = dark ? LINE_DARK_HAIR : PAPER_EDGE;
  const pip = dark ? C.amber : AMBER_DEEP;
  return (
    <View className="flex-row items-center" style={{ gap: 10, marginVertical: 14 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: line }} />
      <Text style={{ color: pip, fontSize: 9, letterSpacing: 4 }}>· · ·</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: line }} />
    </View>
  );
}

function BenefitRow({ glyph, label, dark }: { glyph: string; label: string; dark: boolean }) {
  return (
    <View className="flex-row items-center" style={{ gap: 12 }}>
      <View
        className="items-center justify-center"
        style={{
          width: 34, height: 34, borderRadius: 10,
          backgroundColor: dark ? SAGE_TINT_DARK : SAGE_TINT,
          borderWidth: 1, borderColor: dark ? SAGE_TINT_DARK_BORDER : SAGE_TINT_BORDER,
        }}>
        <Text style={{ fontSize: 20, color: dark ? SAGE_ON_DARK : C.sage, lineHeight: 22 }}>{glyph}</Text>
      </View>
      <Text className="flex-1 text-ink dark:text-ink-d" style={{ fontSize: 14.5, lineHeight: 20, fontWeight: '500' }}>{label}</Text>
    </View>
  );
}

function WaxSeal() {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute', top: -14, right: 14,
        width: 46, height: 46, borderRadius: 999,
        backgroundColor: C.amber,
        transform: [{ rotate: '-12deg' }],
        alignItems: 'center', justifyContent: 'center',
        shadowColor: AMBER_DEEP, shadowOpacity: 0.55, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5,
        borderWidth: 1, borderColor: 'rgba(124,82,16,0.5)',
      }}>
      <Text style={{ color: '#FDF3DC', fontSize: 20, lineHeight: 22, transform: [{ rotate: '12deg' }] }}>♛</Text>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: 4, left: 4, right: 4, bottom: 4, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(253,243,220,0.55)', borderStyle: 'dashed' }}
      />
    </View>
  );
}

function PlanCard({ plan, selected, onPress, dark, t }: { plan: Plan; selected: boolean; onPress: () => void; dark: boolean; t: TFn }) {
  const cardBg = selected
    ? dark ? 'rgba(92,122,107,0.18)' : 'rgba(92,122,107,0.06)'
    : dark ? C.cardD : C.card;
  const borderColor = selected ? (dark ? '#7C9C8B' : C.sage) : (dark ? C.lineD : C.line);
  return (
    <Pressable
      onPress={onPress}
      style={{
        position: 'relative', borderRadius: 18, padding: 14, paddingHorizontal: 16,
        borderWidth: 1.5, borderColor, backgroundColor: cardBg,
        ...(selected
          ? { shadowColor: C.sage, shadowOpacity: 0.30, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 4 }
          : {}),
      }}>
      {plan.ribbonKey && (
        <View
          style={{
            position: 'absolute', top: -10, left: 14,
            backgroundColor: SAGE_DEEP, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999,
            shadowColor: SAGE_DEEP, shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3,
          }}>
          <Text style={{ color: '#FDF6E6', fontSize: 9.5, fontWeight: '800', letterSpacing: 1.6, textTransform: 'uppercase' }}>
            {t(plan.ribbonKey)}
          </Text>
        </View>
      )}
      {plan.saveKey && <WaxSeal />}

      <View className="flex-row items-center" style={{ gap: 12 }}>
        {/* radio */}
        <View
          className="items-center justify-center"
          style={{
            width: 24, height: 24, borderRadius: 12,
            ...(selected
              ? { backgroundColor: C.sage }
              : { borderWidth: 1.5, borderColor: dark ? '#3a3d42' : '#D2C9B8' }),
          }}>
          {selected && <Icon name="check" size={14} strokeWidth={3} color={C.white} />}
        </View>

        {/* title + pricing */}
        <View className="flex-1">
          <View className="flex-row items-center" style={{ gap: 8, marginBottom: 3 }}>
            <Text className="text-ink dark:text-ink-d" style={{ fontFamily: SERIF, fontSize: 17, letterSpacing: -0.2 }}>
              {t(plan.titleKey)}
            </Text>
            {plan.trialKey && (
              <View
                style={{
                  backgroundColor: dark ? 'rgba(184,208,194,0.18)' : 'rgba(92,122,107,0.12)',
                  paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5,
                }}>
                <Text style={{ color: dark ? SAGE_ON_DARK : SAGE_DEEP, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' }}>
                  {t(plan.trialKey)}
                </Text>
              </View>
            )}
          </View>
          <View className="flex-row items-baseline" style={{ gap: 5, flexWrap: 'wrap' }}>
            {plan.then && (
              <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13, fontStyle: 'italic' }}>{t('pw.then')}</Text>
            )}
            <Text className="text-ink dark:text-ink-d" style={{ fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {plan.price}
            </Text>
            <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13 }}>{t(plan.perKey)}</Text>
            {plan.oldPrice && (
              <Text className="text-sub dark:text-sub-d" style={{ fontSize: 13, textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] }}>
                {plan.oldPrice}
              </Text>
            )}
          </View>
        </View>

        {/* aside: per-month + save */}
        {(plan.sub || plan.saveKey) && (
          <View className="items-end">
            {plan.sub && (
              <Text className="text-ink dark:text-ink-d" style={{ fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                {plan.sub}
                {plan.subPerKey && (
                  <Text className="text-sub dark:text-sub-d" style={{ fontWeight: '400' }}>{t(plan.subPerKey)}</Text>
                )}
              </Text>
            )}
            {plan.saveKey && (
              <Text style={{ color: dark ? SAGE_ON_DARK : SAGE_DEEP, fontSize: 11, fontWeight: '700', marginTop: 2, letterSpacing: 0.3 }}>
                {t(plan.saveKey)}
              </Text>
            )}
          </View>
        )}
      </View>
    </Pressable>
  );
}

export default function Paywall() {
  const { dark, t, toast, refreshEntitlement } = useApp();
  // `gate=1` means the paywall was opened as a feature lock from inside the app (not onboarding).
  const { gate } = useLocalSearchParams<{ gate?: string }>();
  const isGate = gate === '1';
  const [planId, setPlanId] = useState(DEFAULT_PLAN_ID);
  const [busy, setBusy] = useState(false);
  // Pay off the onboarding quiz: reflect the user's own stated goal back to them (real data, not
  // a fabricated testimonial). Hidden when there's no quiz answer (e.g. opened as a feature gate).
  const [goal, setGoal] = useState<string | null>(null);
  useEffect(() => { loadQuiz().then((q) => setGoal(q.goal ?? null)); }, []);

  async function finishEntitled() {
    await refreshEntitlement();
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    router.replace('/home');
  }
  async function dismiss() {
    if (isGate) { router.back(); return; }
    await setOnboardingDone();
    router.replace('/home');
  }
  async function purchase() {
    if (busy) return;
    setBusy(true);
    try {
      if (await startTrial(planId)) await finishEntitled();
    } catch {
      toast(t('pw.storeError'));
    } finally { setBusy(false); }
  }
  async function restore() {
    if (busy) return;
    setBusy(true);
    try {
      if (await restorePurchases()) await finishEntitled();
    } catch {
      toast(t('pw.storeError'));
    } finally { setBusy(false); }
  }

  const annual = planId === 'annual';
  const cta = annual ? t('pw.ctaTrial') : t('pw.ctaContinue');

  return (
    <Screen>
      <View className="flex-row justify-end px-3 pt-1">
        <Pressable
          onPress={dismiss}
          className="w-10 h-10 items-center justify-center rounded-full active:bg-black/5 dark:active:bg-white/10">
          <Icon name="x" size={20} color={sub(dark)} />
        </Pressable>
      </View>

      {/* Single-screen content — flex-1 so it never scrolls. */}
      <View className="flex-1 px-6">
        <Text
          className="text-center text-ink dark:text-ink-d"
          style={{ fontFamily: SERIF, fontSize: 30, lineHeight: 34, letterSpacing: -0.4, marginTop: 8 }}>
          {t('pw.title')}
        </Text>
        {goal ? (
          <Text className="text-center" style={{ color: dark ? SAGE_ON_DARK : SAGE_DEEP, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.3, marginTop: 6 }}>
            {t('pw.planFor', { goal }).toUpperCase()}
          </Text>
        ) : null}

        <Divider dark={dark} />

        <View style={{ gap: 14 }}>
          {BENEFITS.map((b) => (
            <BenefitRow key={b.key} glyph={b.glyph} label={t(b.key)} dark={dark} />
          ))}
        </View>

        <Divider dark={dark} />

        <View style={{ gap: 14, marginTop: 2 }}>
          {PLANS.map((p) => (
            <PlanCard
              key={p.id}
              plan={p}
              selected={planId === p.id}
              onPress={() => setPlanId(p.id)}
              dark={dark}
              t={t}
            />
          ))}
        </View>
      </View>

      {/* CTA + footer */}
      <View className="px-6 pt-3 pb-6">
        <Text
          className="text-center text-sub dark:text-sub-d"
          style={{ fontSize: 12, fontStyle: 'italic', marginBottom: 10 }}>
          {t('pw.reassure')}
        </Text>
        <Pressable
          onPress={purchase}
          disabled={busy}
          className="w-full flex-row items-center justify-center"
          style={{
            minHeight: 56, borderRadius: 18, backgroundColor: C.sage, gap: 10,
            shadowColor: C.sage, shadowOpacity: 0.40, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 6,
            opacity: busy ? 0.85 : 1,
          }}>
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={{ color: '#fff', fontSize: 16.5, fontWeight: '700', letterSpacing: 0.1 }}>{cta}</Text>
              <Text style={{ color: '#fff', fontSize: 17 }}>→</Text>
            </>
          )}
        </Pressable>
        <Text
          className="text-center text-sub dark:text-sub-d"
          style={{ fontSize: 10.5, lineHeight: 15, marginTop: 10 }}>
          {t(annual ? 'pw.disclosureAnnual' : 'pw.disclosureWeekly')}
        </Text>

        <View className="flex-row items-center justify-center mt-2" style={{ gap: 8 }}>
          <Pressable onPress={restore} hitSlop={10} className="px-1 py-1">
            <Text className="text-sage" style={{ fontSize: 12, fontWeight: '500' }}>{t('pw.restore')}</Text>
          </Pressable>
          <Text className="text-sub dark:text-sub-d" style={{ fontSize: 12 }}>·</Text>
          <Pressable onPress={() => Linking.openURL(TERMS_URL)} hitSlop={10} className="px-1 py-1">
            <Text className="text-sage" style={{ fontSize: 12, fontWeight: '500' }}>{t('pw.terms')}</Text>
          </Pressable>
          <Text className="text-sub dark:text-sub-d" style={{ fontSize: 12 }}>·</Text>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} hitSlop={10} className="px-1 py-1">
            <Text className="text-sage" style={{ fontSize: 12, fontWeight: '500' }}>{t('pw.privacy')}</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}
