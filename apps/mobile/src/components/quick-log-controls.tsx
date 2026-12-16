import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { PlanItemInput } from '@dwd/core';
import { useTheme } from '@/providers/theme-provider';
import { Action, PrimaryButton } from './primary-button';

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
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 800 && fontScale <= 1.15;
  const size = Math.min(width - 76, Math.max(232, 168 * fontScale));
  return (
    <View style={{ alignItems: 'center', gap: compact ? 8 : 12, paddingVertical: compact ? 0 : 4 }}>
      {mainDrink ? (
        <View
          style={{
            alignSelf: 'stretch',
            paddingVertical: compact ? 6 : 10,
            paddingHorizontal: 14,
            borderRadius: 18,
            gap: 2,
            borderWidth: 1,
            borderColor: colors.selectedBorder,
            backgroundColor: colors.primarySoft,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
                Main drink
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'baseline',
                  flexWrap: 'wrap',
                  columnGap: 8,
                }}
              >
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '600' }}>
                  {mainDrink.label}
                </Text>
                <Text style={typography.body}>
                  {detail ?? `${mainDrink.volumeMl} ml · ${mainDrink.abvPercent}%`}
                </Text>
              </View>
            </View>
            {onEditPlan ? (
              <Action
                label="Edit plan"
                disabled={disabled || busy}
                onPress={onEditPlan}
                style={{ justifyContent: 'center', paddingHorizontal: 8 }}
              >
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>
                  Edit plan
                </Text>
              </Action>
            ) : null}
          </View>
        </View>
      ) : null}
      <Action
        label={accessibleLabel}
        disabled={disabled || busy}
        busy={busy}
        onPress={onLog}
        containerStyle={{ width: size, maxWidth: '100%' }}
        style={{
          width: '100%',
          minHeight: size,
          padding: 24,
          gap: 12,
          justifyContent: 'center',
          alignItems: 'center',
          borderRadius: 999,
          backgroundColor: colors.primaryFill,
          borderWidth: 6,
          borderColor: colors.primarySoft,
        }}
      >
        {busy ? (
          <ActivityIndicator color={colors.onPrimary} accessible={false} />
        ) : (
          <Ionicons name="add" size={52} color={colors.onPrimary} accessible={false} />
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
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: onShot ? 4 : 12,
        }}
      >
        {onShot ? (
          <Action
            label="Log a shot"
            disabled={disabled || busy}
            onPress={onShot}
            style={{
              paddingHorizontal: 12,
              borderRadius: 18,
              backgroundColor: colors.surfaceSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 16 }}>+ Shot</Text>
          </Action>
        ) : null}
        {!hideChaser && (
          <PrimaryButton
            label="Chaser"
            icon="water-outline"
            variant="water"
            disabled={disabled || busy}
            onPress={onChaser}
          />
        )}
        <PrimaryButton
          label={undoLabel}
          icon="arrow-undo-outline"
          variant="quiet"
          disabled={(undoDisabled ?? disabled) || busy || !canUndo}
          onPress={onUndo}
        />
      </View>
      {onChoose ? (
        <PrimaryButton
          label="Choose another drink"
          variant="secondary"
          disabled={disabled || busy}
          onPress={onChoose}
        />
      ) : null}
      {children}
    </View>
  );
}
