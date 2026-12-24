import { Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/providers/theme-provider';

export function SettingsRow({
  label,
  icon,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { colors, typography } = useTheme();
  return (
    <Pressable
      accessible
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={({ pressed }) => ({
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: disabled ? 0.6 : pressed ? 0.8 : 1,
      })}
    >
      {icon ? (
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primarySoft,
          }}
        >
          <Ionicons name={icon} size={20} color={colors.primary} accessible={false} />
        </View>
      ) : null}
      <Text
        style={[
          typography.body,
          { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
        ]}
      >
        {label}
      </Text>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          accessible={false}
          value={value}
          disabled={disabled}
          trackColor={{ false: colors.outline, true: colors.primaryFill }}
          thumbColor={value ? colors.onPrimary : colors.surface}
          ios_backgroundColor={colors.outline}
        />
      </View>
    </Pressable>
  );
}
