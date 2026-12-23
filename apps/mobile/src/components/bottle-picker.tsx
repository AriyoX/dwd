import { useState } from 'react';
import { Text, View, Keyboard } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SvgXml } from 'react-native-svg';
import {
  bottleDescription,
  bottleHelp,
  bottleIllustration,
  searchBottles,
  type BottlePreset,
} from '@dwd/core';
import { useTheme } from '@/providers/theme-provider';
import { Action } from './primary-button';
import { TextField } from './text-field';

export function BottleArt({
  label,
  fraction = 1,
  large = false,
}: {
  label: string;
  fraction?: number;
  large?: boolean;
}) {
  const { colors } = useTheme();
  const xml = bottleIllustration(label, fraction);
  return xml ? (
    <SvgXml xml={xml} width={large ? 36 : 22} height={large ? 72 : 44} accessible={false} />
  ) : (
    <Ionicons
      name="wine-outline"
      size={large ? 32 : 22}
      color={colors.primary}
      accessible={false}
    />
  );
}

export function BottleHint() {
  const { colors, typography } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Action
        label="How sharing works"
        expanded={open}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <Ionicons name="help-circle-outline" size={20} color={colors.primary} accessible={false} />
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.primary, flexShrink: 1 }}>
          How sharing works
        </Text>
      </Action>
      {open && <Text style={typography.body}>{bottleHelp}</Text>}
    </View>
  );
}
export function BottlePicker({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (item: BottlePreset) => void;
}) {
  const { colors, typography } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(5);
  const results = searchBottles(query);
  function close() {
    Keyboard.dismiss();
    setOpen(false);
    setLimit(5);
    setQuery('');
  }
  return (
    <View style={{ backgroundColor: colors.surfaceSoft, borderRadius: 16, paddingHorizontal: 14 }}>
      <Action
        label="Find a bottle"
        expanded={open}
        disabled={disabled}
        onPress={() => (open ? close() : setOpen(true))}
        style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10 }}
      >
        <Ionicons name="search" size={20} color={colors.primary} accessible={false} />
        <Text style={{ flex: 1, color: colors.primary, fontWeight: '600', fontSize: 17 }}>
          Find a bottle
        </Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.primary}
          accessible={false}
        />
      </Action>
      {open && (
        <View style={{ gap: 6, paddingBottom: 10 }}>
          <TextField
            label="Search by name or type"
            returnKeyType="search"
            autoCapitalize="none"
            value={query}
            editable={!disabled}
            autoCorrect={false}
            onChangeText={(value) => {
              setQuery(value);
              setLimit(5);
            }}
          />
          {!results.length && (
            <Text accessibilityLiveRegion="polite" style={typography.body}>
              No match. Enter the bottle name below.
            </Text>
          )}
          {results.slice(0, limit).map((item) => (
            <Action
              key={item.label}
              disabled={disabled}
              label={item.label + ' · ' + bottleDescription(item)}
              onPress={() => {
                close();
                onPick(item);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 6,
                borderBottomWidth: 1,
                borderColor: colors.border,
              }}
            >
              <BottleArt label={item.label} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>
                  {item.label}
                </Text>
                <Text style={typography.body}>{bottleDescription(item)}</Text>
              </View>
            </Action>
          ))}
          {results.length > limit && (
            <Action
              label="Show more"
              disabled={disabled}
              onPress={() => setLimit(limit + 10)}
              style={{ justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 16, color: colors.primary }}>Show more</Text>
            </Action>
          )}
        </View>
      )}
    </View>
  );
}
