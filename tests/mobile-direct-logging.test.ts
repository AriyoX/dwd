import { describe, expect, it } from 'vitest';
import { QuickLogStore } from '@dwd/contracts';
import { quickScope, type NotificationPreferences } from '@dwd/core';
import { importQuick, quickActivity, quickTarget } from '../apps/mobile/src/lib/direct-logging';
import {
  nightChoices,
  nightRemindersOn,
  toggleNightReminders,
  savedNightChoices,
} from '../apps/mobile/src/lib/night-reminders';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = Date.now();
describe('direct Quick Log handoff', () => {
  it.each(['guest', id(1)])(
    'persists a first tap and survives interrupted acknowledgement for %s',
    (owner) => {
      const scope = quickScope(owner === 'guest' ? null : owner);
      let raw: string | null = null;
      const storage = {
        getItem: () => raw,
        setItem: (_key: string, value: string) => {
          raw = value;
        },
      };
      const store = new QuickLogStore(storage, scope, () => id(55));
      store.hydrate();
      expect(quickTarget(store, owner, undefined, id(2), now, false)).toBeNull();
      store.acknowledgeEligibility();
      const target = quickTarget(store, owner, undefined, id(2), now, false);
      if (!target) throw Error('No reservation');
      const tap = { target, time: now, id: id(3), kind: 'shot' as const, review: false };
      expect(importQuick(tap, id(99), store)).toBe(false);
      expect(importQuick(tap, owner, store)).toBe(true);
      const reopened = new QuickLogStore(storage, scope, () => id(56));
      reopened.hydrate();
      expect(importQuick(tap, owner, reopened)).toBe(true);
      expect(reopened.session()?.entries).toHaveLength(1);
      expect(reopened.session()?.entries[0]).toMatchObject({
        id: id(3),
        kind: 'shot',
        recordedAt: new Date(now).toISOString(),
      });
      expect(quickActivity()).toMatchObject({ drinks: 0, chasers: 0, lastDrinkAt: undefined });
      expect(quickActivity(reopened.session())).toMatchObject({
        startedAt: now,
        drinks: 1,
        chasers: 0,
        lastDrinkAt: now,
        endAction: 'finishSession',
      });
      importQuick({ ...tap, id: id(6), kind: 'chaser', time: now + 60000 }, owner, reopened);
      expect(quickActivity(reopened.session())).toMatchObject({
        drinks: 1,
        chasers: 1,
        lastDrinkAt: now,
        lastChaserAt: now + 60000,
      });
      reopened.correct(id(2), id(3), 'remove');
      importQuick(tap, owner, reopened);
      expect(reopened.session()?.entries[0]?.removedAt).toBeTruthy();
      expect(quickActivity(reopened.session())).toMatchObject({
        drinks: 0,
        chasers: 1,
        lastDrinkAt: undefined,
      });
      reopened.finish(id(2));
      expect(() => importQuick({ ...tap, id: id(4) }, owner, reopened)).toThrow('changed');
      expect(reopened.session()).toBeUndefined();
    },
  );
});

describe('night reminder consent', () => {
  const fresh: NotificationPreferences = {
    dailyTimezone: null,
    periodicWaterEnabled: false,
    periodicIntervalMinutes: 60,
    personalPaceEnabled: false,
    plannedEndEnabled: false,
    remindersMutedUntil: null,
    groupAttentionEnabled: true,
    directCheckinsEnabled: true,
  };
  it('uses the deployed defaults until the person turns on the switch', () => {
    expect(nightRemindersOn(fresh)).toBe(false);
    expect(toggleNightReminders(fresh, true)).toEqual({
      ...fresh,
      personalPaceEnabled: true,
      plannedEndEnabled: true,
    });
    expect(toggleNightReminders(fresh, false)).toBe(fresh);
  });
  it('restores custom categories without overriding a pause, daily timezone, group opt-outs or interval', () => {
    const prior = {
      ...fresh,
      dailyTimezone: 'Africa/Kampala',
      periodicWaterEnabled: true,
      periodicIntervalMinutes: 15 as const,
      remindersMutedUntil: '2026-12-30T12:00:00Z',
      groupAttentionEnabled: false,
      directCheckinsEnabled: false,
    };
    expect(toggleNightReminders(prior, true)).toBe(prior);
    const off = toggleNightReminders(prior, false);
    expect(nightRemindersOn(off)).toBe(false);
    expect(
      toggleNightReminders(off, true, savedNightChoices(JSON.stringify(nightChoices(prior)))),
    ).toEqual(prior);
    expect(savedNightChoices('bad')).toBeUndefined();
  });
});
