import { Text, View } from 'react-native';
import { quickTotalsLabel } from '@dwd/core';
import { useTheme } from '@/providers/theme-provider';

export function SessionTally({
  drinks,
  chasers,
  scope,
  status,
}: {
  drinks: number;
  chasers: number;
  scope: string;
  status?: string | undefined;
}) {
  const { colors } = useTheme();
  const caption = { fontSize: 14, color: colors.muted };
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: 16,
        paddingVertical: 12,
        gap: 6,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          columnGap: 8,
        }}
      >
        <Text style={caption}>{scope}</Text>
        {status ? <Text style={caption}>{status}</Text> : null}
      </View>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={quickTotalsLabel(drinks, chasers)}
        style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}
      >
        <Count value={drinks} label={drinks === 1 ? 'drink' : 'drinks'} />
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
        flexGrow: 1,
        flexWrap: 'wrap',
        columnGap: 6,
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
