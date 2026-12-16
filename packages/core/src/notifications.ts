import type { NotificationEvent } from './types/domain';

export const dailyReminderLabel = 'Daily Quick Log check-in at 6 pm';
export function dailyReminderDetail(timezone: string | null) {
  const schedule = timezone ? `Scheduled in ${timezone}. ` : '';
  return `${schedule}Replaces weekend and holiday reminders on your account.`;
}

export const reminderLabels = {
  groupAttentionEnabled: 'Group check-ins',
  directCheckinsEnabled: 'Check-ins from friends',
  personalPaceEnabled: 'Remind me to take a break',
  plannedEndEnabled: 'End-of-night reminder',
  periodicWaterEnabled: 'Remind me to add my drinks',
};

export function notificationCopy(event: Pick<NotificationEvent, 'title' | 'body'>) {
  const normalize = (value: string) =>
    value
      .replace(/\bwaters\b/gi, 'chasers')
      .replace(/\bwater\b/gi, 'chaser')
      .trim();
  const title = normalize(event.title);
  const body = normalize(event.body);
  const withoutPunctuation = (value: string) => value.replace(/[.!?]+$/, '');
  return { title, body: withoutPunctuation(title) === withoutPunctuation(body) ? '' : body };
}
