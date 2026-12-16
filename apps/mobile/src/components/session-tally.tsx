import { Text, View } from 'react-native';
import { quickTotalsLabel } from '@dwd/core';
import { useTheme } from '@/providers/theme-provider';

export function SessionTally({
  drinks,
  chasers,
  scope,
  status,
  highlight = false,
}: {
  drinks: number;
  chasers: number;
  scope: string;
  status?: string | undefined;
  highlight?: boolean;
}) {
  const { colors } = useTheme();
  const caption = { fontSize: 14, color: colors.muted };
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 18,
        padding: 16,
        gap: 14,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 6,
        }}
      >
        <Text style={caption}>{scope}</Text>
        {status ? (
          <Text style={[caption, highlight && { color: colors.danger, fontWeight: '600' }]}>
            {status}
          </Text>
        ) : null}
      </View>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={quickTotalsLabel(drinks, chasers)}
        style={{ flexDirection: 'row', alignItems: 'center' }}
      >
        <Count value={drinks} label={drinks === 1 ? 'drink' : 'drinks'} />
        <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: colors.border }} />
        <Count value={chasers} label={chasers === 1 ? 'chaser' : 'chasers'} />
      </View>
    </View>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flex: 1,
        justifyContent: 'center',
        flexWrap: 'wrap',
        columnGap: 8,
        alignItems: 'baseline',
      }}
    >
      <Text
        style={{
          fontSize: 32,
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
          color: colors.text,
        }}
      >
        {value}
      </Text>
      <Text style={{ fontSize: 16, color: colors.text }}>{label}</Text>
    </View>
  );
}
