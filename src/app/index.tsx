// Entry gate — route to onboarding on first launch, else home.

import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { loadOnboardingDone } from '@/lib/storage';

// DEV ONLY: set EXPO_PUBLIC_RESET_ONBOARDING=1 in .env to always start at the onboarding flow
// (for testing the funnel without clearing app storage). `__DEV__` is false in release builds,
// so this can NEVER ship forcing onboarding. Remove the .env line to restore normal behavior.
const FORCE_ONBOARDING = __DEV__ && process.env.EXPO_PUBLIC_RESET_ONBOARDING === '1';

export default function Index() {
  const [done, setDone] = useState<boolean | null>(null);

  useEffect(() => {
    loadOnboardingDone().then(setDone);
  }, []);

  if (FORCE_ONBOARDING) return <Redirect href="/onboarding" />;
  if (done === null) return null;
  return <Redirect href={done ? '/home' : '/onboarding'} />;
}
