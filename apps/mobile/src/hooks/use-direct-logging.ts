import type { QuickLogStore } from '@dwd/contracts';
import type { NightSnapshot } from '@dwd/core';
import type { NativePendingLog } from '@/lib/offline-logging';

export interface QuickSelection {
  store: QuickLogStore;
  selected: string | undefined;
  continued: string | null;
}
export interface NightSelection {
  snapshot: NightSnapshot | null | undefined;
  records: readonly NativePendingLog[];
  now: number;
  nightId: string;
  readAt?: number | undefined;
}
export type LiveSetting = {
  enabled: boolean;
  allowed: boolean;
  toggle: (enabled: boolean) => void;
};

// Metro substitutes the iOS implementation. Android and Expo Go have no widget bridge.
export const useQuickDestination: (selection: QuickSelection) => void = () => {};
export const useNightDestination: (selection: NightSelection) => void = () => {};
export const syncNightDestination: (
  snapshot: NightSnapshot,
  records: readonly NativePendingLog[],
  readAt?: number,
) => void = () => {};
export const retireDestination: (id: string) => void = () => {};
export function useDirectLogging() {}
export const widgetRoute: (owner: string, key?: string, action?: string) => string = (owner) =>
  owner === 'guest' ? '/quick-log' : '/';
export function useLiveSetting(): LiveSetting | null {
  return null;
}
