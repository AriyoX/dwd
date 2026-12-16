import { MAX_PHOTOS_PER_PERSON_PER_NIGHT, type NightMemoryStatus } from '@dwd/core';

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
const dismissed = new Map<string, string>();

// Keep just the most recent interval per participant and night. Guest session IDs
// survive account adoption, so signing in won't repeat a dismissed switch offer.
export function nightPrompt(key: string, interval = 'once') {
  const storageKey = 'dwd.prompt.v1:' + key;
  return {
    visible(getStorage: () => Storage) {
      if (dismissed.get(storageKey) === interval) return false;
      try {
        return getStorage().getItem(storageKey) !== interval;
      } catch {
        return true;
      }
    },
    dismiss(getStorage: () => Storage) {
      dismissed.set(storageKey, interval);
      try {
        getStorage().setItem(storageKey, interval);
      } catch {
        // A failed preference write must never block logging.
      }
    },
  };
}

export function memoryPrompt(status: NightMemoryStatus | null, owner: string, nightId: string) {
  if (!status?.active || !status.promptAt || status.uploaded >= MAX_PHOTOS_PER_PERSON_PER_NIGHT)
    return null;
  return nightPrompt(`memory:${owner}:${nightId}`, status.promptAt);
}
