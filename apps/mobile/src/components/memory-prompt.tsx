import { useCallback, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { memoryPrompt } from '@dwd/contracts';
import { getNightMemoryStatus } from '@dwd/data';
import { useAccountQuery } from '@/hooks/use-account-query';
import { useTheme } from '@/providers/theme-provider';
import { Panel } from './screen';
import { PrimaryButton } from './primary-button';

export function MemoryPrompt({ nightId, owner }: { nightId: string; owner: string }) {
  const { colors, typography } = useTheme();
  const router = useRouter();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const { data, issue, refresh } = useAccountQuery(
    (client) => getNightMemoryStatus(client, nightId),
    `memory-prompt:${nightId}`,
  );
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') void refresh();
      }, 30_000);
      return () => clearInterval(timer);
    }, [refresh]),
  );
  const prompt = memoryPrompt(data, owner, nightId);
  if (issue || !data || dismissed === data.promptAt || !prompt?.visible(() => localStorage))
    return null;
  return (
    <Panel style={{ backgroundColor: colors.primarySoft, gap: 10, padding: 16 }}>
      <Text
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        style={typography.sectionTitle}
      >
        Add a photo to tonight’s Memories?
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <PrimaryButton
          label="Add a photo"
          icon="camera-outline"
          onPress={() => router.push(`/night/${nightId}/photos`)}
        />
        <PrimaryButton
          label="Not now"
          variant="quiet"
          onPress={() => {
            prompt.dismiss(() => localStorage);
            setDismissed(data.promptAt);
          }}
        />
      </View>
    </Panel>
  );
}
