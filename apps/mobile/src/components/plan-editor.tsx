import { Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { Action } from './primary-button';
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
  const { fontScale } = useWindowDimensions();
  const option = { flexGrow: 1, flexShrink: 1, flexBasis: 136 * fontScale };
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
  function changeQuantity(index: number, change: -1 | 1) {
    onChange(
      items.map((item, i) =>
        i === index ? { ...item, plannedQuantity: item.plannedQuantity + change } : item,
      ),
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <View style={option}>
          <Choice
            compact
            label="Plan drinks"
            selected={mode === 'drinks'}
            disabled={disabled}
            onPress={() => onModeChange('drinks')}
          />
        </View>
        <View style={option}>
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
          <Text
            accessibilityRole="header"
            style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}
          >
            {items.length
              ? `Add to plan · ${items.reduce((sum, p) => sum + p.plannedQuantity, 0)} planned`
              : 'Choose drinks'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {DRINK_PRESETS.map((preset) => (
              <AddDrink
                key={preset.id}
                label={preset.label}
                estimate={preset.estimate === true}
                disabled={
                  disabled || (items.length >= 20 && matchingPresetIndex(items, preset) === -1)
                }
                onPress={() => addPreset(preset)}
              />
            ))}
            <AddDrink
              label="Custom drink"
              custom
              disabled={disabled || items.length >= 20}
              onPress={() => editItem('new')}
            />
          </View>
          {items.length > 1 && (
            <Text style={typography.body}>The circle logs your main drink.</Text>
          )}
          {items.map((item, index) => (
            <Panel
              key={item.id ?? `${item.label}:${index}`}
              style={{ gap: 12, padding: 16, borderRadius: 18 }}
            >
              <View
                style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}
              >
                <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 110 * fontScale, gap: 3 }}>
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
                    {item.label}
                  </Text>
                  <Text style={typography.body}>
                    {item.volumeMl} ml · {item.abvPercent}%
                    {item.sharedBottleId ? ' · shared bottle' : ''}
                  </Text>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    flexGrow: 1,
                    alignItems: 'center',
                    backgroundColor: colors.surfaceSoft,
                    borderRadius: 14,
                  }}
                >
                  <Action
                    label={`Plan fewer ${item.label}`}
                    disabled={disabled || item.plannedQuantity <= 1}
                    onPress={() => changeQuantity(index, -1)}
                    style={{ alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name="remove" size={22} color={colors.primary} accessible={false} />
                  </Action>
                  <Text
                    accessibilityLabel={`${item.plannedQuantity} planned`}
                    style={{
                      color: colors.text,
                      fontSize: 18,
                      fontWeight: '600',
                      minWidth: 40,
                      flexGrow: 1,
                      textAlign: 'center',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {item.plannedQuantity}
                  </Text>
                  <Action
                    label={`Plan more ${item.label}`}
                    disabled={disabled || item.plannedQuantity >= 50}
                    onPress={() => changeQuantity(index, 1)}
                    style={{ alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name="add" size={22} color={colors.primary} accessible={false} />
                  </Action>
                </View>
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <Action
                  label={`Main drink, ${item.label}`}
                  selected={item.isQuickLog}
                  disabled={disabled}
                  onPress={() => onChange(items.map((p, i) => ({ ...p, isQuickLog: i === index })))}
                  style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}
                >
                  <Ionicons
                    name={item.isQuickLog ? 'radio-button-on' : 'radio-button-off'}
                    color={colors.primary}
                    size={20}
                    accessible={false}
                  />
                  <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>
                    Main drink
                  </Text>
                </Action>
                {!item.sharedBottleId && (
                  <Action
                    label={`Edit ${item.label}`}
                    disabled={disabled}
                    onPress={() => editItem(index)}
                    style={{ alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>
                      Edit
                    </Text>
                  </Action>
                )}
                <Action
                  label={`Remove ${item.label} from plan`}
                  disabled={disabled}
                  onPress={() => remove(index)}
                  style={{ alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ color: colors.muted, fontSize: 15 }}>Remove</Text>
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

function AddDrink({
  label,
  estimate,
  custom,
  disabled,
  onPress,
}: {
  label: string;
  estimate?: boolean;
  custom?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <Action
      label={custom ? 'Add custom drink' : label + (estimate ? ' · estimate' : '')}
      disabled={disabled}
      onPress={onPress}
      containerStyle={{
        flexBasis: custom ? '100%' : 128 * fontScale,
        minWidth: '46%',
        flexGrow: 1,
        flexShrink: 1,
      }}
      style={{
        flexGrow: 1,
        minHeight: 52,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        backgroundColor: colors.surface,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 }}>
        {label}
        {estimate ? (
          <Text style={{ color: colors.muted, fontSize: 14, fontWeight: '400' }}> (estimate)</Text>
        ) : null}
      </Text>
      <Ionicons name="add" size={20} color={colors.primary} accessible={false} />
    </Action>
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
