import { quickRecordSchema, type QuickRecord, type QuickSession } from '@dwd/core';
import { z } from 'zod';

const backupSchema = z.strictObject({
  format: z.literal('dwd-guest-quick-log'),
  version: z.literal(1),
  record: quickRecordSchema,
});

export type GuestQuickLogBackup = z.infer<typeof backupSchema>;

export function createGuestQuickLogBackup(record: QuickRecord): GuestQuickLogBackup | null {
  if (record.scope !== 'guest') return null;

  const boundSessions = new Set(record.operations.map((operation) => operation.sessionId));
  if (record.intent && (record.intent.accountId || record.intent.nightId))
    boundSessions.add(record.intent.sessionId);
  const sessions = record.sessions.filter(
    (session) =>
      session.claimedBy === null &&
      !boundSessions.has(session.id) &&
      session.entries.every((entry) => entry.destination === null),
  );
  if (!sessions.length) return null;

  const undo = record.undo;
  return {
    format: 'dwd-guest-quick-log',
    version: 1,
    record: {
      ...record,
      eligible: false,
      sessions,
      activeSessionId: sessions.find((session) => session.state === 'active')?.id ?? null,
      operations: [],
      synced: {},
      intent: sessions.some((session) => session.id === record.intent?.sessionId)
        ? record.intent
        : null,
      undo: sessions.some(
        (session) =>
          session.id === undo?.sessionId &&
          session.entries.some(
            (entry) => entry.id === undo.entryId && entry.revision === undo.revision,
          ),
      )
        ? undo
        : null,
    },
  };
}

export function readGuestQuickLogBackup(raw: string): GuestQuickLogBackup {
  try {
    const { record } = backupSchema.parse(JSON.parse(raw));
    const backup = createGuestQuickLogBackup(record);
    if (backup && backup.record.sessions.length === record.sessions.length) return backup;
  } catch {
    // Schema failures and unrelated files get the same recovery instruction.
  }
  throw new Error('Choose a guest Quick Log backup downloaded from DWD.');
}

function alreadyRestored(existing: QuickSession, backup: QuickSession) {
  const entries = new Map(existing.entries.map((entry) => [entry.id, entry]));
  return backup.entries.every((entry) => {
    const local = entries.get(entry.id);
    return (
      local !== undefined &&
      local.recordedAt === entry.recordedAt &&
      local.sequence === entry.sequence &&
      (local.revision > entry.revision ||
        JSON.stringify({ ...local, destination: null }) === JSON.stringify(entry))
    );
  });
}

export function mergeGuestQuickLogBackup(current: QuickRecord, backup: GuestQuickLogBackup) {
  const conflict = 'This backup overlaps with logs changed on this device. Keep both copies.';
  if (current.scope !== 'guest') throw new Error('Open guest Quick Log before restoring.');

  const existing = new Map(current.sessions.map((session) => [session.id, session]));
  const incoming = backup.record.sessions.filter((session) => {
    const local = existing.get(session.id);
    if (!local) return true;
    if (!alreadyRestored(local, session)) throw new Error(conflict);
    return false;
  });
  if (!incoming.length) return current;

  const sessions = current.activeSessionId
    ? incoming.map((session) =>
        session.state === 'active'
          ? { ...session, state: 'finished' as const, finishedAt: session.updatedAt }
          : session,
      )
    : incoming;
  const added = new Set(sessions.map((session) => session.id));
  const result = quickRecordSchema.safeParse({
    ...current,
    sessions: [...current.sessions, ...sessions],
    activeSessionId:
      current.activeSessionId ?? incoming.find((session) => session.state === 'active')?.id ?? null,
    undo:
      current.undo ?? (added.has(backup.record.undo?.sessionId ?? '') ? backup.record.undo : null),
    intent:
      current.intent ??
      (added.has(backup.record.intent?.sessionId ?? '') ? backup.record.intent : null),
  });
  if (!result.success) throw new Error(conflict);
  return result.data;
}
