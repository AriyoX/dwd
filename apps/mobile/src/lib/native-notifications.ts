import { z } from 'zod';
import type { NotificationEvent } from '@dwd/core';
export type PushState = 'off' | 'ready' | 'denied' | 'unavailable' | 'connecting' | 'pending';

export function deviceNotificationStatus({
  state,
  enabled,
}: {
  state: PushState;
  enabled: boolean;
}) {
  return {
    ready: 'On',
    off: 'Off',
    denied: 'Blocked',
    unavailable: 'Unavailable',
    connecting: 'Turning on…',
    pending: enabled ? 'Waiting to turn on' : 'Waiting to turn off',
  }[state];
}

const payload = z.object({
  eventId: z.uuid(),
  recipientUserId: z.uuid(),
  nightId: z.uuid().nullable(),
});
export function notificationTarget(data: unknown, owner: string) {
  const parsed = payload.safeParse(data);
  return parsed.success && parsed.data.recipientUserId === owner ? parsed.data : null;
}
export function notificationRoute(event: NotificationEvent) {
  if (event.eventType === 'daily_checkin') return '/quick-log';
  if (event.eventType === 'preplot') {
    const campaign =
      /^\/night\/new\?source=push&campaign=([a-z_]+)&notificationId=([0-9a-f-]+)$/.exec(
        event.deepLink,
      );
    if (campaign && campaign[2] === event.id)
      return `/night/new?source=push&campaign=${campaign[1]}&notificationId=${event.id}`;
    return '/night/new';
  }
  // Never navigate to arbitrary URLs supplied by a push message.
  return event.nightId ? `/night/${event.nightId}` : '/notifications';
}
export const pushPreferenceKey = (owner: string) => `dwd.mobile.push.v1:${owner}`;
export const pushRegistrationKey = (owner: string) => `dwd.mobile.push-registration.v1:${owner}`;
export const INSTALLATION_KEY = 'dwd.mobile.installation.v1';
export function pushPermissionAllowed(permission: { granted: boolean; ios?: { status: number } }) {
  return permission.granted || permission.ios?.status === 3; // iOS provisional authorization
}
export function pushProjectId(
  extra: unknown,
  easId: string | undefined,
  configured: unknown,
): string | null {
  const parsed = z.object({ eas: z.object({ projectId: z.string() }) }).safeParse(extra);
  const value =
    typeof configured === 'string' && configured
      ? configured
      : (easId ?? (parsed.success ? parsed.data.eas.projectId : null));
  return typeof value === 'string' && z.uuid().safeParse(value).success ? value : null;
}
