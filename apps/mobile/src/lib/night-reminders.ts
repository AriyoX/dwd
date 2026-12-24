import type { NotificationPreferences } from '@dwd/core';

export function nightChoices(p: NotificationPreferences) {
  return {
    personalPaceEnabled: p.personalPaceEnabled,
    plannedEndEnabled: p.plannedEndEnabled,
    periodicWaterEnabled: p.periodicWaterEnabled,
  };
}
export function nightRemindersOn(p: ReturnType<typeof nightChoices>) {
  return p.personalPaceEnabled || p.plannedEndEnabled || p.periodicWaterEnabled;
}

// No writes on read or sign-in. The master switch only changes personal night
// categories. Device permission, group messages, daily consent and interval are separate.
export function toggleNightReminders(
  p: NotificationPreferences,
  enabled: boolean,
  previous?: ReturnType<typeof nightChoices>,
) {
  if (nightRemindersOn(p) === enabled) return p;
  const choices =
    enabled && previous && nightRemindersOn(previous)
      ? previous
      : { personalPaceEnabled: enabled, plannedEndEnabled: enabled, periodicWaterEnabled: false };
  return { ...p, ...choices };
}

export function savedNightChoices(raw: string | null) {
  if (!raw) return;
  try {
    const p = JSON.parse(raw) as NotificationPreferences;
    const choices = nightChoices(p);
    if (Object.values(choices).every((value) => typeof value === 'boolean')) return choices;
  } catch {
    /* A missing device snapshot never changes server preferences on load. */
  }
}
