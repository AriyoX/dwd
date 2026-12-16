import { Stack, useRouter } from 'expo-router';
import { Text } from 'react-native';
import {
  dailyReminderLabel,
  dailyReminderDetail,
  reminderLabels,
  type NotificationPreferences,
} from '@dwd/core';
import {
  getNotificationPreferences,
  setDailyReminder,
  setReminderPause,
  updateNotificationPreferences,
  getPreplotPreferences,
  updatePreplotPreferences,
} from '@dwd/data';
import { Choice } from '@/components/choice';
import { PrimaryButton } from '@/components/primary-button';
import { LoadingPanel, Notice, Panel, RetryPanel, Screen } from '@/components/screen';
import { SettingsRow } from '@/components/settings-row';
import { useAccountQuery } from '@/hooks/use-account-query';
import { useNightAction } from '@/hooks/use-night-action';
import { useNow } from '@/hooks/use-night';
import { useSupabase } from '@/providers/supabase-provider';
import { useTheme } from '@/providers/theme-provider';
import { useNotifications } from '@/providers/notifications-provider';
import { NavigationRow } from '@/components/navigation-row';
import { deviceNotificationStatus } from '@/lib/native-notifications';
import { CampaignCountrySettings } from '@/components/campaign-country-settings';

export default function RemindersScreen() {
  const { session } = useSupabase();
  const router = useRouter();
  const push = useNotifications();
  const query = useAccountQuery(getNotificationPreferences);
  return (
    <Screen insetTop={false} sheetTitle="Reminders">
      <Stack.Screen options={{ title: 'Reminders' }} />
      <NavigationRow
        label="Notifications & inbox"
        detail={deviceNotificationStatus(push)}
        icon="notifications-outline"
        onPress={() => router.push('/notifications')}
      />
      {!query.data ? (
        query.issue ? (
          <RetryPanel issue={query.issue} retry={() => void query.refresh()} />
        ) : (
          <LoadingPanel />
        )
      ) : (
        <ReminderControls key={session?.user.id} initial={query.data} refresh={query.refresh} />
      )}
      <CampaignCountrySettings key={`country:${session?.user.id}`} />
    </Screen>
  );
}

function PreplotControls() {
  const query = useAccountQuery(getPreplotPreferences);
  const action = useNightAction(query.refresh);
  const { client } = useSupabase();
  const { typography } = useTheme();
  if (!query.data)
    return query.issue ? (
      <RetryPanel issue={query.issue} retry={() => void query.refresh()} />
    ) : (
      <LoadingPanel />
    );
  const preferences = query.data;
  return (
    <Panel>
      <Text accessibilityRole="header" style={typography.sectionTitle}>
        Before you head out
      </Text>
      <SettingsRow
        label="Weekend and holiday reminders"
        value={preferences.enabled}
        disabled={action.busy}
        onChange={(enabled) => {
          if (client)
            void action.run(() => updatePreplotPreferences(client, { ...preferences, enabled }));
        }}
      />
      {preferences.enabled ? (
        <SettingsRow
          label="Include Sundays"
          value={preferences.sundayEnabled}
          disabled={action.busy}
          onChange={(sundayEnabled) => {
            if (client)
              void action.run(() =>
                updatePreplotPreferences(client, { ...preferences, sundayEnabled }),
              );
          }}
        />
      ) : null}
      {action.issue ? <Notice error message={action.issue} /> : null}
    </Panel>
  );
}

function ReminderControls({
  initial,
  refresh,
}: {
  initial: NotificationPreferences;
  refresh: () => Promise<void>;
}) {
  const { client } = useSupabase();
  const { typography } = useTheme();
  const now = useNow();
  const preferences = initial;
  const action = useNightAction(refresh);
  const paused = Boolean(
    preferences.remindersMutedUntil && Date.parse(preferences.remindersMutedUntil) > now,
  );
  function save(patch: Partial<NotificationPreferences>) {
    if (client)
      void action.run(
        () => updateNotificationPreferences(client, { ...preferences, ...patch }),
        'Reminder settings saved.',
      );
  }
  return (
    <>
      <Panel>
        <SettingsRow
          label={dailyReminderLabel}
          value={Boolean(preferences.dailyTimezone)}
          disabled={action.busy}
          onChange={(enabled) => {
            if (client)
              void action.run(() =>
                setDailyReminder(
                  client,
                  enabled ? Intl.DateTimeFormat().resolvedOptions().timeZone : null,
                ),
              );
          }}
        />
        <Text style={typography.body}>{dailyReminderDetail(preferences.dailyTimezone)}</Text>
      </Panel>
      {!preferences.dailyTimezone ? <PreplotControls /> : null}
      <Panel>
        <Text accessibilityRole="header" style={typography.sectionTitle}>
          Log reminders
        </Text>
        <Notice message="A nudge when you haven’t logged for a while. Settings apply to your account across devices." />
        <SettingsRow
          label={reminderLabels.periodicWaterEnabled}
          value={preferences.periodicWaterEnabled}
          disabled={action.busy}
          onChange={(periodicWaterEnabled) => save({ periodicWaterEnabled })}
        />
        {preferences.periodicWaterEnabled
          ? ([15, 30, 45, 60] as const).map((minutes) => (
              <Choice
                key={minutes}
                label={minutes === 60 ? 'Every hour' : `Every ${minutes} minutes`}
                selected={preferences.periodicIntervalMinutes === minutes}
                disabled={action.busy}
                onPress={() => save({ periodicIntervalMinutes: minutes })}
              />
            ))
          : null}
        {paused && preferences.remindersMutedUntil ? (
          <Notice
            message={`Paused until ${new Date(preferences.remindersMutedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
          />
        ) : null}
        {preferences.periodicWaterEnabled || preferences.dailyTimezone || paused ? (
          <PrimaryButton
            label={paused ? 'Resume reminders' : 'Pause for 1 hour'}
            icon={paused ? 'play-outline' : 'pause-outline'}
            variant="secondary"
            busy={action.busy}
            onPress={() => {
              if (client)
                void action.run(
                  () => setReminderPause(client, paused ? null : 60),
                  paused ? 'Reminders resumed.' : 'Reminders paused for 1 hour.',
                );
            }}
          />
        ) : null}
      </Panel>
      <Panel>
        <Text accessibilityRole="header" style={typography.sectionTitle}>
          Other reminders
        </Text>
        <SettingsRow
          label={reminderLabels.groupAttentionEnabled}
          value={preferences.groupAttentionEnabled}
          disabled={action.busy}
          onChange={(groupAttentionEnabled) => save({ groupAttentionEnabled })}
        />
        <SettingsRow
          label={reminderLabels.directCheckinsEnabled}
          value={preferences.directCheckinsEnabled}
          disabled={action.busy}
          onChange={(directCheckinsEnabled) => save({ directCheckinsEnabled })}
        />
        <SettingsRow
          label={reminderLabels.personalPaceEnabled}
          value={preferences.personalPaceEnabled}
          disabled={action.busy}
          onChange={(personalPaceEnabled) => save({ personalPaceEnabled })}
        />
        <SettingsRow
          label={reminderLabels.plannedEndEnabled}
          value={preferences.plannedEndEnabled}
          disabled={action.busy}
          onChange={(plannedEndEnabled) => save({ plannedEndEnabled })}
        />
      </Panel>
      {action.issue ? <Notice error message={action.issue} /> : null}
      {action.notice ? <Notice dismissible message={action.notice} /> : null}
    </>
  );
}
