import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { quickNightOffer } from '@dwd/core';
import { getActiveNights } from '@dwd/data';
import { useAccountQuery } from '@/hooks/use-account-query';
import { useTheme } from '@/providers/theme-provider';
import { Panel } from './screen';
import { PrimaryButton } from './primary-button';

export function ActiveNightOffer({
  onReview,
  disabled,
}: {
  onReview: (id?: string) => void;
  disabled: boolean;
}) {
  const { data, issue, refresh } = useAccountQuery(getActiveNights, 'active-nights');
  const { colors, typography } = useTheme();
  const [dismissed, setDismissed] = useState('');
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => void refresh(), 45000);
      return () => clearInterval(timer);
    }, [refresh]),
  );
  const offer = quickNightOffer(data ?? []);
  if (issue || !offer || dismissed === offer.key) return null;
  return (
    <Panel style={{ backgroundColor: colors.primarySoft, gap: 10, padding: 16 }}>
      <Text style={typography.sectionTitle}>{offer.title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <PrimaryButton
          label={offer.action}
          disabled={disabled}
          onPress={() => onReview(offer.nightId)}
        />
        <PrimaryButton variant="quiet" label="Not now" onPress={() => setDismissed(offer.key)} />
      </View>
    </Panel>
  );
}
