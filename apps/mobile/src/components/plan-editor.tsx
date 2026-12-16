import { Text, View } from 'react-native';
import { useState } from 'react';
import {
  DRINK_PRESETS,
  matchingPresetIndex,
  presetToPlanItem,
  type DrinkPreset,
  type PlanItemInput,
} from '@dwd/core';
import { useTheme } from '@/providers/theme-provider';
import { Choice } from './choice';
import { Action, PrimaryButton } from './primary-button';
import { Notice, Panel } from './screen';
import { CustomDrinkForm } from './custom-drink-form';
import { DrinkQuantity } from './drink-quantity';

export function PlanEditor({
  items,
  onChange,
  mode,
  onModeChange,
  disabled = false,
  onEditingChange,
}: {
  items: PlanItemInput[];
  onChange: (items: PlanItemInput[]) => void;
  mode: 'unselected' | 'water_only' | 'drinks';
  onModeChange: (mode: 'water_only' | 'drinks') => void;
  disabled?: boolean;
  onEditingChange?: (editing: boolean) => void;
}) {
  const { colors, typography } = useTheme();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const controlsDisabled = disabled;
  function editItem(value: typeof editing) {
    setEditing(value);
    onEditingChange?.(value !== null);
  }
  function saveItem(index: number | 'new', item: PlanItemInput) {
    onChange(
      index === 'new'
        ? [...items, { ...item, isQuickLog: items.length === 0 }]
        : items.map((p, i) => (i === index ? { ...p, ...item } : p)),
    );
    editItem(null);
  }
  function addPreset(preset: DrinkPreset) {
    const existing = items[matchingPresetIndex(items, preset)];
    if (!existing && items.length >= 20) return;
    onChange(
      existing
        ? items.map((item) =>
            item === existing
              ? { ...item, plannedQuantity: Math.min(50, item.plannedQuantity + 1) }
              : item,
          )
        : [...items, { ...presetToPlanItem(preset), isQuickLog: items.length === 0 }],
    );
  }
  function remove(index: number) {
    const next = items.filter((_, i) => i !== index);
    onChange(
      next.map((item, i) => ({
        ...item,
        isQuickLog: next.some((p) => p.isQuickLog) ? item.isQuickLog : i === 0,
      })),
    );
  }
  if (editing !== null) {
    return (
      <CustomPlanItem
        key={editing}
        item={editing === 'new' ? undefined : items[editing]}
        disabled={disabled}
        onCancel={() => editItem(null)}
        onSave={(item) => saveItem(editing, item)}
      />
    );
  }
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Choice
            compact
            label="Plan drinks"
            selected={mode === 'drinks'}
            disabled={disabled}
            onPress={() => onModeChange('drinks')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Choice
            compact
            label="Chaser only"
            selected={mode === 'water_only'}
            disabled={disabled}
            onPress={() => onModeChange('water_only')}
          />
        </View>
      </View>
      {mode === 'drinks' ? (
        <>
          <Text style={typography.sectionTitle}>
            {items.length
              ? `Add to plan · ${items.reduce((sum, p) => sum + p.plannedQuantity, 0)} planned`
              : 'Choose drinks'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {DRINK_PRESETS.map((preset) => (
              <View key={preset.id} style={{ flexGrow: 1, flexBasis: '46%' }}>
                <PrimaryButton
                  label={preset.label + (preset.estimate ? ' · estimate' : '')}
                  icon="add-outline"
                  variant="secondary"
                  disabled={
                    disabled || (items.length >= 20 && matchingPresetIndex(items, preset) === -1)
                  }
                  onPress={() => addPreset(preset)}
                />
              </View>
            ))}
          </View>
          <PrimaryButton
            label="Add custom drink"
            icon="add-outline"
            variant="quiet"
            disabled={disabled || items.length >= 20}
            onPress={() => editItem('new')}
          />
          {items.length ? (
            <Text style={typography.body}>The circle logs your main drink.</Text>
          ) : null}
          {items.map((item, index) => (
            <Panel
              key={item.id ?? `${item.label}:${index}`}
              style={{
                gap: 6,
                padding: 14,
                borderColor: item.isQuickLog ? colors.selectedBorder : colors.border,
              }}
            >
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
                {item.label}
              </Text>
              <Text style={typography.body}>
                {item.volumeMl} ml · {item.abvPercent}%
                {item.sharedBottleId ? ' · shared bottle' : ''}
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <Action
                  label={`Plan fewer ${item.label}`}
                  disabled={controlsDisabled || item.plannedQuantity <= 1}
                  onPress={() =>
                    onChange(
                      items.map((p, i) =>
                        i === index ? { ...p, plannedQuantity: p.plannedQuantity - 1 } : p,
                      ),
                    )
                  }
                  style={{
                    minHeight: 48,
                    minWidth: 48,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    backgroundColor: colors.surfaceSoft,
                  }}
                >
                  <Text style={{ fontSize: 24, color: colors.text }}>−</Text>
                </Action>
                <Text
                  accessibilityLabel={`${item.plannedQuantity} planned`}
                  style={{ color: colors.text, fontSize: 18, flex: 1, textAlign: 'center' }}
                >
                  {item.plannedQuantity} planned
                </Text>
                <Action
                  label={`Plan more ${item.label}`}
                  disabled={controlsDisabled || item.plannedQuantity >= 50}
                  onPress={() =>
                    onChange(
                      items.map((p, i) =>
                        i === index ? { ...p, plannedQuantity: p.plannedQuantity + 1 } : p,
                      ),
                    )
                  }
                  style={{
                    minHeight: 48,
                    minWidth: 48,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    backgroundColor: colors.surfaceSoft,
                  }}
                >
                  <Text style={{ fontSize: 24, color: colors.text }}>+</Text>
                </Action>
              </View>
              <Choice
                compact
                label="Main drink"
                selected={item.isQuickLog}
                disabled={controlsDisabled}
                onPress={() => onChange(items.map((p, i) => ({ ...p, isQuickLog: i === index })))}
              />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                }}
              >
                {!item.sharedBottleId ? (
                  <PrimaryButton
                    label={`Edit ${item.label}`}
                    variant="quiet"
                    disabled={controlsDisabled}
                    onPress={() => editItem(index)}
                  />
                ) : null}
                <Action
                  label={`Remove ${item.label} from plan`}
                  disabled={controlsDisabled}
                  onPress={() => remove(index)}
                  style={{ minHeight: 48, justifyContent: 'center' }}
                >
                  <Text style={{ color: colors.danger, fontSize: 15 }}>Remove from plan</Text>
                </Action>
              </View>
            </Panel>
          ))}
          <Text style={typography.body}>A plan is not a safe drinking limit.</Text>
        </>
      ) : null}
    </View>
  );
}

function CustomPlanItem({
  item,
  disabled,
  onSave,
  onCancel,
}: {
  item: PlanItemInput | undefined;
  disabled: boolean;
  onSave: (item: PlanItemInput) => void;
  onCancel: () => void;
}) {
  const [quantity, setQuantity] = useState(item ? String(item.plannedQuantity) : '1');
  const [issue, setIssue] = useState<string | null>(null);
  return (
    <Panel>
      <CustomDrinkForm
        initial={item}
        disabled={disabled}
        onCancel={onCancel}
        onSave={(drink) => {
          const count = Number(quantity);
          if (!Number.isInteger(count) || count < 1 || count > 50) {
            setIssue('Choose 1 to 50 drinks.');
            return;
          }
          onSave({
            ...item,
            ...drink,
            plannedQuantity: count,
            isQuickLog: item?.isQuickLog ?? false,
          });
        }}
      >
        <DrinkQuantity
          label="Planned drinks"
          value={quantity}
          disabled={disabled}
          onChange={(value) => {
            setQuantity(value);
            setIssue(null);
          }}
        />
        {issue ? <Notice error message={issue} /> : null}
      </CustomDrinkForm>
    </Panel>
  );
}
