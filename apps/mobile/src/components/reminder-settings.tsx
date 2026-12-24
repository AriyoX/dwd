import { useState } from 'react';
import { Text } from 'react-native';
import {
  dailyReminderLabel,
  dailyReminderDetail,
  reminderLabels,
  type NotificationPreferences,
} from '@dwd/core';
import {
  getNotificationPreferences,
  getPreplotPreferences,
  setDailyReminder,
  setReminderPause,
  updateNotificationPreferences,
  updatePreplotPreferences,
} from '@dwd/data';
import { useAccountQuery } from '@/hooks/use-account-query';
import { useNightAction } from '@/hooks/use-night-action';
import { useNow } from '@/hooks/use-night';
import { useSupabase } from '@/providers/supabase-provider';
import { useTheme } from '@/providers/theme-provider';
import { actorClient } from '@/lib/actor-client';
import {
  nightChoices,
  nightRemindersOn,
  savedNightChoices,
  toggleNightReminders,
} from '@/lib/night-reminders';
import { LoadingPanel, Notice, RetryPanel } from './screen';
import { SettingsRow } from './settings-row';
import { SettingsSection } from './settings-section';
import { NavigationRow } from './navigation-row';
import { Choice } from './choice';

export function ReminderSettings() {
  const query = useAccountQuery(getNotificationPreferences);
  if (!query.data)
    return query.issue ? (
      <RetryPanel issue={query.issue} retry={() => void query.refresh()} />
    ) : (
      <LoadingPanel />
    );
  return <Controls preferences={query.data} refresh={query.refresh} />;
}

function Controls({
  preferences: p,
  refresh,
}: {
  preferences: NotificationPreferences;
  refresh: () => Promise<void>;
}) {
  const { client, session } = useSupabase();
  const { typography } = useTheme();
  const [custom, setCustom] = useState(false);
  const action = useNightAction(refresh);
  const now = useNow();
  const pause =
    p.remindersMutedUntil && Date.parse(p.remindersMutedUntil) > now
      ? new Date(p.remindersMutedUntil)
      : null;
  const enabled = nightRemindersOn(p);
  const connection = client && session ? actorClient(client, session.access_token) : null;
  const storageKey = `dwd.night-reminders.v1:${session?.user.id}`;
  const busy = action.busy || !connection;
  function save(patch: Partial<NotificationPreferences>) {
    if (!connection) return;
    const next = { ...p, ...patch };
    // The deployed update RPC clears a mute if neither scheduled category
    // remains enabled. Never silently resume a user's other campaigns.
    if (pause && !next.periodicWaterEnabled && !p.dailyTimezone) {
      setPauseWarning(true);
      return;
    }
    void action.run(async () => {
      if (enabled && !nightRemindersOn(next)) {
        globalThis.localStorage.setItem(storageKey, JSON.stringify(nightChoices(p)));
      }
      return updateNotificationPreferences(connection, next);
    });
  }
  const [pauseWarning, setPauseWarning] = useState(false);
  return (
    <>
      <SettingsSection title="Account">
        <SettingsRow
          label="Night reminders"
          icon="moon-outline"
          value={enabled}
          disabled={busy}
          onChange={(value) => {
            const previous = value
              ? savedNightChoices(globalThis.localStorage.getItem(storageKey))
              : undefined;
            save(toggleNightReminders(p, value, previous));
          }}
        />
        <NavigationRow
          icon="options-outline"
          label={custom ? 'Hide options' : 'Customise'}
          onPress={() => setCustom(!custom)}
          showChevron={!custom}
        />
        {pause || p.periodicWaterEnabled || p.dailyTimezone ? (
          <NavigationRow
            icon={pause ? 'play-outline' : 'pause-outline'}
            label={pause ? 'Resume scheduled check-ins' : 'Pause scheduled check-ins for 1 hour'}
            {...(pause
              ? { detail: pause.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
              : {})}
            disabled={busy}
            showChevron={false}
            onPress={() => {
              if (connection)
                void action.run(() => setReminderPause(connection, pause ? null : 60));
            }}
          />
        ) : null}
      </SettingsSection>
      {pause && pauseWarning ? (
        <Notice message="Resume scheduled check-ins before changing this setting." />
      ) : null}
      {custom ? (
        <>
          <SettingsSection title="During a night">
            <SettingsRow
              label="Break check-in"
              value={p.personalPaceEnabled}
              disabled={busy}
              onChange={(personalPaceEnabled) => save({ personalPaceEnabled })}
            />
            <SettingsRow
              label={reminderLabels.plannedEndEnabled}
              value={p.plannedEndEnabled}
              disabled={busy}
              onChange={(plannedEndEnabled) => save({ plannedEndEnabled })}
            />
            <SettingsRow
              label="Log check-ins"
              value={p.periodicWaterEnabled}
              disabled={busy}
              onChange={(periodicWaterEnabled) => save({ periodicWaterEnabled })}
            />
            {p.periodicWaterEnabled
              ? ([15, 30, 45, 60] as const).map((minutes) => (
                  <Choice
                    key={minutes}
                    compact
                    label={minutes === 60 ? 'Every hour' : `Every ${minutes} minutes`}
                    disabled={busy}
                    selected={p.periodicIntervalMinutes === minutes}
                    onPress={() => save({ periodicIntervalMinutes: minutes })}
                  />
                ))
              : null}
          </SettingsSection>
          <SettingsSection title="People">
            <SettingsRow
              label={reminderLabels.groupAttentionEnabled}
              value={p.groupAttentionEnabled}
              disabled={busy}
              onChange={(groupAttentionEnabled) => save({ groupAttentionEnabled })}
            />
            <SettingsRow
              label={reminderLabels.directCheckinsEnabled}
              value={p.directCheckinsEnabled}
              disabled={busy}
              onChange={(directCheckinsEnabled) => save({ directCheckinsEnabled })}
            />
          </SettingsSection>
          <SettingsSection title="Scheduled check-ins">
            <SettingsRow
              label={dailyReminderLabel}
              value={Boolean(p.dailyTimezone)}
              disabled={busy}
              onChange={(value) => {
                if (connection)
                  void action.run(() =>
                    setDailyReminder(
                      connection,
                      value ? Intl.DateTimeFormat().resolvedOptions().timeZone : null,
                    ),
                  );
              }}
            />
            <Text style={[typography.body, { paddingVertical: 10 }]}>
              {dailyReminderDetail(p.dailyTimezone)}
            </Text>
            {!p.dailyTimezone ? <WeekendSettings /> : null}
          </SettingsSection>
        </>
      ) : null}
      {action.issue ? <Notice error message={action.issue} /> : null}
    </>
  );
}

function WeekendSettings() {
  const query = useAccountQuery(getPreplotPreferences);
  const action = useNightAction(query.refresh);
  const { client, session } = useSupabase();
  const p = query.data;
  if (!p)
    return query.issue ? (
      <RetryPanel issue={query.issue} retry={() => void query.refresh()} />
    ) : (
      <LoadingPanel />
    );
  const connection = client && session ? actorClient(client, session.access_token) : null;
  return (
    <>
      <SettingsRow
        label="Weekend and holiday reminders"
        disabled={action.busy}
        value={p.enabled}
        onChange={(enabled) => {
          if (connection)
            void action.run(() => updatePreplotPreferences(connection, { ...p, enabled }));
        }}
      />
      {p.enabled ? (
        <SettingsRow
          label="Include Sundays"
          disabled={action.busy}
          value={p.sundayEnabled}
          onChange={(sundayEnabled) => {
            if (connection)
              void action.run(() => updatePreplotPreferences(connection, { ...p, sundayEnabled }));
          }}
        />
      ) : null}
      {action.issue ? <Notice error message={action.issue} /> : null}
    </>
  );
}
