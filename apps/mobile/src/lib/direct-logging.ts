import {
  calculateEthanolGrams,
  calculateLoggedEthanol,
  calculatePlanTotal,
  canUserEndOrExtendNight,
  canUserLeaveNight,
  hasUnknownAmounts,
  quickCounts,
  quickMainDrink,
  quickLinkedNight,
  unresolvedQuickTransfers,
  QUICK_LOG_STALE_MS,
  type AlcoholLog,
  type NightSnapshot,
  type QuickKind,
  type QuickScope,
  type QuickSession,
  type WaterLog,
} from '@dwd/core';
import type { QuickLogStore } from '@dwd/contracts';
import { bottleLogIssue, nightAccess } from './night-features';
import { makePendingLog, pendingForSnapshot, type NativePendingLog } from './offline-logging';

export interface DirectTarget {
  owner: string;
  scope: QuickScope | 'night';
  destination: string;
  expires: number;
  first: boolean;
  needsReview: boolean;
  member?: string;
  revision?: number;
  plan?: string;
  bottle?: string;
}
export interface DirectTap {
  id: string;
  time: number;
  kind: QuickKind;
  target: DirectTarget;
  review: boolean;
}

export type LiveEndAction = 'endNight' | 'leaveNight' | 'finishSession';

// The host keeps the reconciliation IDs private. ActivityKit receives only totals.
export interface LiveSession {
  startedAt?: number;
  drinks: number;
  chasers: number;
  lastDrinkAt?: number | undefined;
  lastChaserAt?: number | undefined;
  planGrams?: number;
  plannedDrinks?: number;
  loggedGrams?: number;
  endAction?: LiveEndAction | undefined;
  pending: boolean;
  entryIds: string[];
  readAt?: number | undefined;
}

export interface LiveReceipt {
  id: string;
  kind: 'drink' | 'chaser';
  time: number;
  ethanolGrams?: number;
  acceptedAt: number;
}

function latestTime(times: string[]) {
  const latest = times.reduce((latest, time) => {
    const date = Date.parse(time);
    return Number.isFinite(date) ? Math.max(latest, date) : latest;
  }, -Infinity);
  return Number.isFinite(latest) ? latest : undefined;
}

export function quickActivity(session?: QuickSession): LiveSession {
  const entries = session?.entries ?? [];
  const counts = quickCounts(entries);
  const active = entries.filter((entry) => !entry.removedAt);
  return {
    ...(session ? { startedAt: Date.parse(session.createdAt) } : {}),
    drinks: counts.drink,
    chasers: counts.chaser,
    lastDrinkAt: latestTime(
      active.filter((entry) => entry.kind !== 'chaser').map((entry) => entry.recordedAt),
    ),
    lastChaserAt: latestTime(
      active.filter((entry) => entry.kind === 'chaser').map((entry) => entry.recordedAt),
    ),
    endAction: 'finishSession',
    pending: false,
    entryIds: entries.map((entry) => entry.id).sort(),
  };
}

export function nightActivity(
  snapshot: NightSnapshot,
  records: readonly NativePendingLog[],
  readAt?: number,
): LiveSession | undefined {
  const { actor } = nightAccess(snapshot);
  if (!actor) return undefined;
  const drinks = actor.drinkLogs.filter((log) => !log.deletedAt);
  const chasers = actor.waterLogs.filter((log) => !log.deletedAt);
  const earlier = actor.quickLogs ?? [];
  const quick = quickCounts(earlier);
  const pending = pendingForSnapshot(snapshot, records).filter(
    (record) =>
      record.nightMemberId === actor.id &&
      record.status !== 'permanent_failure' &&
      record.status !== 'needs_confirmation',
  );
  const pendingDrinks = pending.filter((record) => record.kind === 'alcohol');
  const pendingChasers = pending.filter((record) => record.kind === 'water');
  const items = actor.planItems.filter((item) => !item.archivedAt);
  const plan = calculatePlanTotal(items);
  const knownPlan =
    plan > 0 &&
    actor.planSetupCompletedAt !== null &&
    !hasUnknownAmounts(earlier) &&
    pendingDrinks.every((record) => record.drinkSnapshot);
  // A drink count represents the plan only when all servings are equivalent.
  // Keep the existing ethanol-based progress for mixed plans and custom pours.
  const serving = items[0];
  const sameServing = (item: { volumeMl: number; abvPercent: number }) =>
    item.volumeMl === serving?.volumeMl && item.abvPercent === serving.abvPercent;
  const countPlan =
    knownPlan &&
    quick.drink === 0 &&
    items.every(sameServing) &&
    drinks.every(sameServing) &&
    pendingDrinks.every((record) => record.drinkSnapshot && sameServing(record.drinkSnapshot));
  return {
    startedAt: Date.parse(snapshot.night.startsAt),
    drinks: drinks.length + quick.drink + pendingDrinks.length,
    chasers: chasers.length + quick.chaser + pendingChasers.length,
    lastDrinkAt: latestTime([
      ...drinks.map((log) => log.consumedAt),
      ...earlier
        .filter((log) => !log.deletedAt && log.kind !== 'chaser')
        .map((log) => log.recordedAt),
      ...pendingDrinks.map((record) => record.consumedAt),
    ]),
    lastChaserAt: latestTime([
      ...chasers.map((log) => log.consumedAt),
      ...earlier
        .filter((log) => !log.deletedAt && log.kind === 'chaser')
        .map((log) => log.recordedAt),
      ...pendingChasers.map((record) => record.consumedAt),
    ]),
    ...(knownPlan
      ? {
          planGrams: plan,
          ...(countPlan
            ? { plannedDrinks: items.reduce((sum, item) => sum + item.plannedQuantity, 0) }
            : {}),
          loggedGrams:
            calculateLoggedEthanol(drinks) +
            pendingDrinks.reduce((total, record) => {
              const drink = record.drinkSnapshot;
              return total + (drink ? calculateEthanolGrams(drink.volumeMl, drink.abvPercent) : 0);
            }, 0),
        }
      : {}),
    endAction: canUserEndOrExtendNight(snapshot.currentUserId, snapshot.night)
      ? 'endNight'
      : canUserLeaveNight(snapshot.currentUserId, snapshot.night, actor)
        ? 'leaveNight'
        : undefined,
    pending: pending.length > 0,
    entryIds: [
      ...actor.drinkLogs.map((log) => log.idempotencyKey),
      ...actor.waterLogs.map((log) => log.idempotencyKey),
      ...earlier.map((log) => log.id),
      ...pending.map((record) => record.idempotencyKey),
    ].sort(),
    readAt,
  };
}

export function liveReceipt(log: AlcoholLog | WaterLog): LiveReceipt | undefined {
  if (log.deletedAt) return undefined;
  return {
    id: log.idempotencyKey,
    kind: 'ethanolGrams' in log ? 'drink' : 'chaser',
    time: Date.parse(log.consumedAt),
    ...('ethanolGrams' in log ? { ethanolGrams: log.ethanolGrams } : {}),
    acceptedAt: Date.now(),
  };
}

export function quickTarget(
  store: QuickLogStore,
  owner: string,
  selected: string | undefined,
  reservation: string,
  now: number,
  continued: boolean,
): DirectTarget | null {
  const { record, blocked, hydrated, saved } = store.getSnapshot();
  const active = store.session();
  if (
    !hydrated ||
    !saved ||
    blocked ||
    !record.eligible ||
    (store.scope !== 'guest' && store.scope !== `account:${owner}`) ||
    (selected && selected !== active?.id) ||
    (record.intent?.accountId && record.intent.accountId !== owner) ||
    (active &&
      (active.state !== 'active' ||
        quickLinkedNight(active) ||
        (store.scope === 'guest' && active.claimedBy) ||
        unresolvedQuickTransfers(record).some((op) => op.sessionId === active.id)))
  )
    return null;
  const expires = (active && !continued ? Date.parse(active.updatedAt) : now) + QUICK_LOG_STALE_MS;
  return expires > now
    ? {
        owner,
        scope: store.scope,
        destination: active?.id ?? reservation,
        first: !active,
        expires,
        needsReview: false,
      }
    : null;
}

export function nightTarget(
  snapshot: NightSnapshot,
  owner: string,
  now: number,
  records: readonly NativePendingLog[],
): DirectTarget | null {
  const { actor, canLog } = nightAccess(snapshot);
  const expires = Date.parse(snapshot.night.endsAt);
  if (
    !canLog ||
    !actor ||
    actor.memberType !== 'account' ||
    actor.userId !== owner ||
    snapshot.currentUserId !== owner ||
    actor.nightId !== snapshot.night.id ||
    !(expires > now)
  )
    return null;
  const main = quickMainDrink(actor);
  const target: DirectTarget = {
    owner,
    scope: 'night',
    destination: snapshot.night.id,
    member: actor.id,
    revision: actor.planRevision,
    expires,
    first: false,
    needsReview: false,
  };
  if (
    !main ||
    main.nightMemberId !== actor.id ||
    actor.planItems.filter((i) => i.isQuickLog && !i.archivedAt).length > 1 ||
    bottleLogIssue(snapshot, actor.id, { planItemId: main.id })
  )
    return target;
  const preview = makePendingLog(
    snapshot,
    actor.id,
    { planItemId: main.id },
    records,
    main.id,
    new Date(now).toISOString(),
  );
  return {
    ...target,
    plan: main.id,
    ...(main.sharedBottleId ? { bottle: main.sharedBottleId } : {}),
    needsReview: preview.status === 'needs_confirmation',
  };
}

export function replayNight(
  tap: DirectTap,
  owner: string,
  fresh: NightSnapshot,
  records: readonly NativePendingLog[],
  now: number,
) {
  const t = tap.target;
  if (
    t.scope !== 'night' ||
    t.owner !== owner ||
    fresh.currentUserId !== owner ||
    fresh.night.id !== t.destination ||
    t.member !== fresh.currentMemberId ||
    tap.kind === 'shot' ||
    tap.time >= t.expires
  )
    return null;
  const current = nightTarget(fresh, owner, now, records);
  if (
    !current ||
    !current.member ||
    (tap.kind === 'drink' &&
      (!t.plan ||
        current.plan !== t.plan ||
        t.revision !== current.revision ||
        current.bottle !== t.bottle))
  )
    return null;
  return makePendingLog(
    fresh,
    current.member,
    tap.kind === 'chaser' ? 'water' : { planItemId: current.plan ?? '' },
    records,
    tap.id,
    new Date(tap.time).toISOString(),
  );
}

export function importQuick(tap: DirectTap, owner: string, store: QuickLogStore) {
  const t = tap.target;
  if (
    t.owner !== owner ||
    t.scope !== store.scope ||
    tap.time >= t.expires ||
    (store.scope !== 'guest' && store.scope !== `account:${owner}`)
  )
    return false;
  store.log(tap.kind, {
    id: tap.id,
    sessionId: t.destination,
    first: t.first,
    at: new Date(tap.time).toISOString(),
  });
  return store.getSnapshot().saved;
}
