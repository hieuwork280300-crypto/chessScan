// Renders an in-app legal document (Terms or Privacy) from the content blocks in constants/legal.
// Matches the app's sub-screen chrome (Screen + chevron-back header + scrolling body), so Terms /
// Privacy open inside the app instead of a browser. Body copy is English (see constants/legal).

import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { useApp } from '@/lib/AppContext';
import { TERMS_DOC, PRIVACY_DOC, type LegalBlock } from '@/constants/legal';

function Block({ b }: { b: LegalBlock }) {
  if ('h' in b) {
    return <Text className="text-[15px] font-bold text-ink dark:text-ink-d mt-5 mb-1.5">{b.h}</Text>;
  }
  if ('ul' in b) {
    return (
      <View className="mb-2 gap-1.5">
        {b.ul.map((li, i) => (
          <View key={i} className="flex-row gap-2">
            <Text className="text-sage text-[14px] leading-[21px]">•</Text>
            <Text className="flex-1 text-[14px] leading-[21px] text-sub dark:text-sub-d">{li}</Text>
          </View>
        ))}
      </View>
    );
  }
  return <Text className="text-[14px] leading-[21px] text-sub dark:text-sub-d mb-2">{b.p}</Text>;
}

export function LegalDoc({ kind }: { kind: 'terms' | 'privacy' }) {
  const { t } = useApp();
  const blocks = kind === 'terms' ? TERMS_DOC : PRIVACY_DOC;
  const title = kind === 'terms' ? t('settings.terms') : t('settings.privacy');
  return (
    <Screen>
      <View className="flex-row items-center px-3 pb-1">
        <IconButton
          name="chevronLeft"
          label={t('common.back')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        />
        <Text className="text-[20px] font-bold text-ink dark:text-ink-d ml-1">{title}</Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pb-12">
        {blocks.map((b, i) => (
          <Block key={i} b={b} />
        ))}
      </ScrollView>
    </Screen>
  );
}
