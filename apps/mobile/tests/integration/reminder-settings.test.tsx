/* eslint-disable @typescript-eslint/no-deprecated -- Exercise consent changes without a real account. */
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dailyReminderLabel, type NotificationPreferences } from '@dwd/core';
import { ReminderSettings } from '@/components/reminder-settings';
import NotificationScreen from '../../app/notifications';
import LegacyReminderScreen from '../../app/reminders';
import NightReminderScreen from '../../app/night/[nightId]/reminders';

const test = vi.hoisted(() => ({
  prefs: {} as NotificationPreferences,
  update: vi.fn(),
  daily: vi.fn(),
  pause: vi.fn(),
  weekend: vi.fn(),
}));
vi.mock('react-native', () => ({ Text: 'Text' }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('expo-router', () => ({ useRouter: vi.fn() }));
vi.mock('@/providers/supabase-provider', () => ({
  useSupabase: () => ({ session: { user: { id: 'self' }, access_token: 'test' }, client: {} }),
}));
vi.mock('@/providers/theme-provider', () => ({ useTheme: () => ({ typography: {} }) }));
vi.mock('@/providers/notifications-provider', () => ({ useNotifications: vi.fn() }));
vi.mock('@/components/choice', () => ({ Choice: 'Choice' }));
vi.mock('@/components/tour-screen', () => ({ TourScreen: 'Screen', TourTarget: 'Target' }));
vi.mock('@/components/screen', () => ({ Notice: 'Notice' }));
vi.mock('@/components/settings-row', () => ({ SettingsRow: 'Switch' }));
vi.mock('@/components/settings-section', () => ({ SettingsSection: 'Group' }));
vi.mock('@/components/navigation-row', () => ({ NavigationRow: 'Row' }));
vi.mock('@/components/primary-button', () => ({ Action: 'Action', PrimaryButton: 'Button' }));
vi.mock('@/hooks/use-night', () => ({ useNow: () => Date.parse('2026-12-23T10:00:00Z') }));
vi.mock('@/hooks/use-account-query', () => ({
  useAccountQuery: (loader: unknown) => ({
    data: loader === test.weekend ? { enabled: true, sundayEnabled: false } : test.prefs,
    refresh: vi.fn(),
  }),
}));
vi.mock('@dwd/data', () => ({
  getPreplotPreferences: test.weekend,
  getNotificationPreferences: vi.fn(),
  getMyNotificationEvents: vi.fn(),
  acknowledgeNotification: vi.fn(),
  setDailyReminder: test.daily,
  setReminderPause: test.pause,
  updateNotificationPreferences: test.update,
  updatePreplotPreferences: vi.fn(),
}));
let tree: ReactTestRenderer;
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  test.prefs = {
    personalPaceEnabled: false,
    plannedEndEnabled: false,
    periodicWaterEnabled: false,
    periodicIntervalMinutes: 45,
    groupAttentionEnabled: false,
    directCheckinsEnabled: true,
    dailyTimezone: null,
    remindersMutedUntil: null,
  };
  await act(() => {
    tree = create(createElement(ReminderSettings));
  });
});
afterEach(async () => {
  await act(() => tree.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const change = (label: string, value: boolean) =>
  act(() => {
    const toggle = tree.root.findByProps({ label }).props['onChange'] as (v: boolean) => void;
    toggle(value);
  });
const press = (label: string) =>
  act(() => {
    const onPress = tree.root.findByProps({ label }).props['onPress'] as () => void;
    onPress();
  });
it('keeps both legacy reminder links on the same screen as the inbox', () => {
  expect(LegacyReminderScreen).toBe(NotificationScreen);
  expect(NightReminderScreen).toBe(NotificationScreen);
});
it('does not write on upgrade and keeps time and group opt-outs when opting in', async () => {
  expect(test.update).not.toHaveBeenCalled();
  expect(tree.root.findAllByProps({ label: dailyReminderLabel })).toHaveLength(0);
  await change('Night reminders', true);
  expect(test.update).toHaveBeenCalledWith(expect.anything(), {
    ...test.prefs,
    personalPaceEnabled: true,
    plannedEndEnabled: true,
  });
  expect(test.daily).not.toHaveBeenCalled();
});
it('keeps the scheduled pause and daily replacement visible without opting into weekends', async () => {
  test.prefs = {
    ...test.prefs,
    dailyTimezone: 'Africa/Nairobi',
    remindersMutedUntil: '2026-12-23T10:45:00Z',
  };
  await act(() => tree.update(createElement(ReminderSettings)));
  await press('Customise');
  expect(tree.root.findAllByProps({ label: 'Weekend and holiday reminders' })).toHaveLength(0);
  expect(tree.root.findByProps({ label: dailyReminderLabel }).props['value']).toBe(true);
  expect(test.pause).not.toHaveBeenCalled();
  await press('Resume scheduled check-ins');
  expect(test.pause).toHaveBeenCalledWith(expect.anything(), null);
  expect(test.daily).not.toHaveBeenCalled();
});
