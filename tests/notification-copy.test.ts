import { describe, expect, it } from 'vitest';
import { notificationCopy } from '@dwd/core';
import { deviceNotificationStatus } from '../apps/mobile/src/lib/native-notifications';

describe('notification display', () => {
  it('removes a repeated title but keeps distinct information', () => {
    expect(notificationCopy({ title: 'Alex checked in', body: 'Alex checked in.' })).toEqual({
      title: 'Alex checked in',
      body: '',
    });
    expect(notificationCopy({ title: 'Your daily check-in', body: 'Open Quick Log.' }).body).toBe(
      'Open Quick Log.',
    );
  });
  it('uses consistent device states without losing pending changes', () => {
    expect(deviceNotificationStatus({ state: 'denied', enabled: true })).toBe('Blocked');
    expect(deviceNotificationStatus({ state: 'pending', enabled: false })).toBe(
      'Waiting to turn off',
    );
    expect(deviceNotificationStatus({ state: 'ready', enabled: true })).toBe('On');
  });
});
