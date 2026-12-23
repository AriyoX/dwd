import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { PlanItemInput } from '@dwd/core';
import { useTheme } from '@/providers/theme-provider';
import { Action } from './primary-button';

/** Keep the familiar Quick Log controls in both local sessions and planned nights. */
export function QuickLogControls({
  label,
  accessibleLabel = label,
  detail,
  mainDrink,
  disabled = false,
  busy = false,
  canUndo = true,
  undoDisabled,
  onLog,
  onChaser,
  onShot,
  hideChaser = false,
  onEditPlan,
  onUndo,
  onChoose,
  undoLabel = 'Undo',
  children,
}: {
  label: string;
  accessibleLabel?: string;
  detail?: string;
  mainDrink?: Pick<PlanItemInput, 'label' | 'volumeMl' | 'abvPercent'> | undefined;
  disabled?: boolean;
  busy?: boolean;
  canUndo?: boolean;
  undoDisabled?: boolean;
  onLog: () => void;
  onChaser: () => void;
  onShot?: () => void;
  hideChaser?: boolean;
  onEditPlan?: (() => void) | undefined;
  onUndo: () => void;
  onChoose?: (() => void) | undefined;
  undoLabel?: string;
  children?: ReactNode;
}) {
  const { colors, typography } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // Let the label set the height at large text sizes and for long drink names.
  const stacked = fontScale > 1.3 || label.length > 22;
  const size = Math.min(width - 48, Math.max(232, 168 * fontScale));
  const blocked = disabled || busy;
  return (
    <View style={{ alignItems: 'center', gap: 20 }}>
      <Action
        label={accessibleLabel}
        disabled={blocked}
        busy={busy}
        onPress={onLog}
        containerStyle={{ width: stacked ? '100%' : size, maxWidth: 416 }}
        style={{
          width: '100%',
          ...(stacked ? { minHeight: 144 } : { aspectRatio: 1 }),
          padding: 24,
          gap: 12,
          justifyContent: 'center',
          alignItems: 'center',
          borderRadius: stacked ? 24 : 999,
          backgroundColor: colors.primaryFill,
          borderWidth: 6,
          borderColor: colors.primarySoft,
        }}
      >
        {busy ? (
          <ActivityIndicator color={colors.onPrimary} accessible={false} />
        ) : (
          <Ionicons
            name="add"
            size={stacked ? 34 : 52}
            color={colors.onPrimary}
            accessible={false}
          />
        )}
        <Text
          style={{
            color: colors.onPrimary,
            fontSize: 22,
            fontWeight: '600',
            textAlign: 'center',
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
      </Action>
      {!mainDrink && detail ? (
        <Text style={{ ...typography.body, textAlign: 'center' }}>{detail}</Text>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          gap: 12,
          flexWrap: 'wrap',
          alignSelf: 'center',
          width: '100%',
          maxWidth: 416,
        }}
      >
        {onShot && (
          <LogAction
            icon="add-outline"
            label="Log a shot"
            text="Shot"
            disabled={blocked}
            onPress={onShot}
          />
        )}
        {onChoose && (
          <LogAction
            icon="swap-horizontal-outline"
            label="Choose another drink"
            text="Another drink"
            disabled={blocked}
            onPress={onChoose}
          />
        )}
        {!hideChaser && (
          <LogAction icon="water-outline" label="Chaser" disabled={blocked} onPress={onChaser} />
        )}
        <LogAction
          icon="arrow-undo-outline"
          label={undoLabel}
          text="Undo"
          disabled={(undoDisabled ?? disabled) || busy || !canUndo}
          onPress={onUndo}
        />
      </View>
      {mainDrink && (
        <View
          style={{
            alignSelf: 'stretch',
            paddingTop: 12,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <View style={{ flexBasis: 150, flexGrow: 1, gap: 3 }}>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
              {mainDrink.label}
            </Text>
            <Text style={typography.body}>
              {detail ?? `${mainDrink.volumeMl} ml · ${mainDrink.abvPercent}%`}
            </Text>
          </View>
          {onEditPlan && (
            <Action
              label="Edit plan"
              disabled={blocked}
              onPress={onEditPlan}
              style={{ justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>
                Edit plan
              </Text>
            </Action>
          )}
        </View>
      )}
      {children}
    </View>
  );
}

function LogAction({
  icon,
  label,
  text = label,
  disabled,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  text?: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <Action
      label={label}
      disabled={disabled}
      onPress={onPress}
      containerStyle={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: fontScale > 1.3 ? '100%' : 80 * fontScale,
      }}
      style={{
        flexGrow: 1,
        minHeight: fontScale > 1.3 ? 56 : 76,
        flexDirection: fontScale > 1.3 ? 'row' : 'column',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: colors.surfaceSoft,
        borderRadius: 16,
        paddingVertical: 14,
        paddingHorizontal: 4,
        gap: 6,
      }}
    >
      <Ionicons name={icon} size={22} color={colors.primary} accessible={false} />
      <Text
        style={{
          color: colors.text,
          textAlign: 'center',
          fontWeight: '600',
          fontSize: 15,
          flexShrink: 1,
        }}
      >
        {text}
      </Text>
    </Action>
  );
}
