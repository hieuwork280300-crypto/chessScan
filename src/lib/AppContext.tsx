// App-wide context: dark mode, language, profile, toast. Loads from AsyncStorage once.
// Screens read this instead of prop-drilling (the prototype passed these as `common`).

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useColorScheme } from 'nativewind';
import { makeT, type TFn } from '@/lib/i18n';
import {
  DEFAULT_PROFILE, loadDark, loadLang, loadProfile, saveDark, saveLang, saveProfile,
  loadLastCrash, clearLastCrash, loadSound, saveSound,
} from '@/lib/storage';
import { setSoundEnabled } from '@/lib/sound';
import { isSubscribed } from '@/lib/purchases';
import type { Lang, UserProfile } from '@/types/chess';

interface AppCtx {
  ready: boolean;
  dark: boolean;
  toggleDark: () => void;
  soundOn: boolean;
  toggleSound: () => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: TFn;
  profile: UserProfile;
  setProfile: (updates: Partial<UserProfile>) => void;
  toast: (msg: string) => void;
  toastMsg: string | null;
  dismissToast: () => void;
  // Subscription entitlement — the single source of truth screens read to gate Pro features.
  entitled: boolean;
  refreshEntitlement: () => Promise<void>;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used within <AppProvider>');
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { setColorScheme } = useColorScheme();
  const [ready, setReady] = useState(false);
  const [dark, setDark] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [lang, setLangState] = useState<Lang>('en');
  const [profile, setProfileState] = useState<UserProfile>(DEFAULT_PROFILE);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [entitled, setEntitled] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      let loadedLang: Lang = 'en';
      try {
        const [d, l, p, sub, snd] = await Promise.all([loadDark(), loadLang(), loadProfile(), isSubscribed(), loadSound()]);
        loadedLang = l;
        setDark(d);
        setColorScheme(d ? 'dark' : 'light');
        setSoundOn(snd);
        setSoundEnabled(snd);
        setLangState(l);
        setProfileState(p);
        setEntitled(sub);
      } catch {
        // A storage/SDK failure must never wedge the app on the splash screen — fall through to
        // defaults and still mark ready.
      } finally {
        setReady(true);
      }
      // If the previous session crashed, the global handler persisted it — surface it once so the
      // cause is visible in-app, then clear it.
      try {
        const crash = await loadLastCrash();
        if (crash) {
          await clearLastCrash();
          toast(makeT(loadedLang)('crash.last', { msg: crash.message }));
        }
      } catch { /* diagnostics only — never block startup on this */ }
    })();
  }, [setColorScheme]);

  // Clear the toast auto-dismiss timer only on UNMOUNT. It must NOT live in the storage-load effect
  // above: if that effect re-runs (e.g. setColorScheme's identity changes on a re-render), its cleanup
  // would cancel an in-flight dismiss timer and leave the toast stuck on screen until the next
  // navigation — the "Saved to your games" toast that won't go away.
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  async function refreshEntitlement() {
    setEntitled(await isSubscribed());
  }

  const t = useMemo(() => makeT(lang), [lang]);

  function toggleDark() {
    setDark((d) => {
      const next = !d;
      setColorScheme(next ? 'dark' : 'light');
      saveDark(next);
      return next;
    });
  }
  function toggleSound() {
    setSoundOn((s) => {
      const next = !s;
      setSoundEnabled(next);
      saveSound(next);
      return next;
    });
  }
  function setLang(l: Lang) {
    setLangState(l);
    saveLang(l);
  }
  function setProfile(updates: Partial<UserProfile>) {
    setProfileState((p) => {
      const np = { ...p, ...updates };
      saveProfile(np);
      return np;
    });
  }
  function toast(msg: string) {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 1800);
  }
  function dismissToast() {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMsg(null);
  }

  const value: AppCtx = {
    ready, dark, toggleDark, soundOn, toggleSound, lang, setLang, t, profile, setProfile,
    toast, toastMsg, dismissToast, entitled, refreshEntitlement,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
