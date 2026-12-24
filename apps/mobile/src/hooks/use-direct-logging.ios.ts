import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Alert, AppState, NativeModules } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import {
  quickScope,
  type DrinkLogResult,
  type NightSnapshot,
  type WaterLogResult,
} from '@dwd/core';
import { getNightSnapshot } from '@dwd/data';
import { useSupabase } from '@/providers/supabase-provider';
import { useConnectivity } from '@/providers/connectivity-provider';
import { useOffline } from '@/providers/offline-provider';
import { actorClient } from '@/lib/actor-client';
import { withRequestTimeout } from '@/lib/request-timeout';
import { nativeQuickStore } from '@/lib/quick-log';
import { nativeLogSender } from '@/lib/offline-logging-api';
import {
  importQuick,
  liveReceipt,
  nightActivity,
  nightTarget,
  quickActivity,
  quickTarget,
  replayNight,
  type DirectTarget,
  type DirectTap,
  type LiveReceipt,
  type LiveSession,
} from '@/lib/direct-logging';
import type { NativePendingLog } from '@/lib/offline-logging';
import type { LiveSetting, NightSelection, QuickSelection } from './use-direct-logging';

const bridge = NativeModules['DWDLogging'] as { exchange(input: string): string } | undefined;
type Response = {
  target?: DirectTarget;
  key?: string;
  live: boolean;
  allowed: boolean;
  taps: DirectTap[];
};
function exchange(operation: string, data: Record<string, unknown> = {}): Response | null {
  if (!bridge) return null;
  try {
    const result = bridge.exchange(JSON.stringify({ operation, ...data }));
    return result ? (JSON.parse(result) as Response) : null;
  } catch {
    return null;
  }
}
export function retireDestination(id: string) {
  exchange('retire', { id });
}

// A snapshot from another screen can refresh only the already selected night.
export function syncNightDestination(
  snapshot: NightSnapshot,
  records: readonly NativePendingLog[],
  readAt?: number,
) {
  if (!bridge) return;
  const selected = exchange('status')?.target;
  if (
    selected?.scope !== 'night' ||
    selected.owner !== snapshot.currentUserId ||
    selected.destination !== snapshot.night.id
  )
    return;
  const target = nightTarget(snapshot, snapshot.currentUserId, Date.now(), records);
  exchange('update', {
    target,
    session: target ? nightActivity(snapshot, records, readAt) : undefined,
    id: snapshot.night.id,
    owner: snapshot.currentUserId,
    readAt,
  });
}

export function useLiveSetting(): LiveSetting | null {
  const [state, setState] = useState(() => exchange('status'));
  useFocusEffect(
    useCallback(() => {
      const refresh = () => setState(exchange('status'));
      refresh();
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') refresh();
      });
      return () => sub.remove();
    }, []),
  );
  return state
    ? {
        enabled: state.live,
        allowed: state.allowed,
        toggle(enabled) {
          const result = exchange('live', { enabled });
          if (result) setState(result);
          else Alert.alert('Could not save Live Activities. Try again.');
        },
      }
    : null;
}

// Only a focused logger chooses a destination. Screens underneath a sheet or a
// different logger cannot replace it through a subscription or background refresh.
export function useQuickDestination({ store, selected, continued }: QuickSelection) {
  const { session, access } = useSupabase();
  const owner = session?.user.id ?? 'guest';
  const record = store.getSnapshot();
  const id = record.record.activeSessionId;
  const reservation = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!bridge || access === 'restoring' || (access !== 'ready' && access !== 'signed-out'))
        return;
      if (id) reservation.current = null;
      const existing = exchange('status')?.target;
      reservation.current ??=
        existing?.first && existing.scope === store.scope && existing.owner === owner
          ? existing.destination
          : Crypto.randomUUID();
      if (record !== store.getSnapshot()) return;
      const target = quickTarget(
        store,
        owner,
        selected,
        reservation.current,
        Date.now(),
        !!id && continued === id,
      );
      exchange('select', { target, session: target ? quickActivity(store.session()) : undefined });
    }, [access, store, owner, selected, continued, id, record]),
  );
}

export function useNightDestination({ snapshot, records, now, nightId, readAt }: NightSelection) {
  const { session, access } = useSupabase();
  const owner = session?.user.id;
  const choice = useRef<'choose' | 'waiting' | 'keep' | 'switch'>('choose');
  const latest = useRef<{ target: DirectTarget; session: LiveSession | undefined } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!owner || !nightId) return;
      choice.current = 'choose';
      return () => {
        latest.current = null;
      };
    }, [nightId, owner]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!bridge || !owner || access !== 'ready' || !snapshot || snapshot.night.id !== nightId)
        return;
      const target = nightTarget(snapshot, owner, now, records);
      const session = target ? nightActivity(snapshot, records, readAt) : undefined;
      latest.current = target ? { target, session } : null;
      if (!target) {
        syncNightDestination(snapshot, records, readAt);
        return;
      }
      if (choice.current === 'waiting' || choice.current === 'keep') return;
      const previous = exchange('status')?.target;
      if (
        choice.current === 'choose' &&
        previous?.scope === 'night' &&
        previous.owner === owner &&
        previous.destination !== nightId &&
        previous.expires > Date.now()
      ) {
        choice.current = 'waiting';
        Alert.alert('Switch widget to this night?', snapshot.night.title, [
          {
            text: 'Keep previous night',
            style: 'cancel',
            onPress: () => {
              choice.current = 'keep';
            },
          },
          {
            text: 'Switch',
            onPress: () => {
              if (
                !latest.current ||
                latest.current.target.owner !== owner ||
                latest.current.target.destination !== nightId ||
                latest.current.target.expires <= Date.now() ||
                exchange('status')?.target?.destination !== previous.destination
              )
                return;
              choice.current = 'switch';
              exchange('select', latest.current);
            },
          },
        ]);
        return;
      }
      choice.current = 'switch';
      exchange('select', { target, session });
    }, [access, owner, snapshot, records, now, nightId, readAt]),
  );
}

export function useDirectLogging() {
  const { session, access, client } = useSupabase();
  const { outbox } = useOffline();
  const { online } = useConnectivity();
  const router = useRouter();
  const owner = session?.user.id ?? 'guest';
  const ready = access === 'ready' || access === 'signed-out';
  useLayoutEffect(() => {
    if (!bridge || access === 'restoring') return;
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const apiKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    exchange('auth', {
      owner: ready ? owner : null,
      access:
        ready && session && url && apiKey
          ? {
              owner,
              url,
              apiKey,
              token: session.access_token,
              expires: (session.expires_at ?? 0) * 1000,
            }
          : null,
    });
    const sub = client?.auth.onAuthStateChange((event, next) => {
      if (event !== 'INITIAL_SESSION' && (next?.user.id ?? 'guest') !== owner) exchange('auth');
    }).data.subscription;
    return () => sub?.unsubscribe();
  }, [client, owner, session, access, ready]);

  useLayoutEffect(() => {
    if (!bridge || !ready) return;
    let active = true;
    let running = false;
    const ack = (id: string, message?: string, receipt?: LiveReceipt) =>
      exchange('ack', { id, owner, message, receipt });
    const guest = nativeQuickStore('guest');
    const account = nativeQuickStore(quickScope(session?.user.id));
    function invalidate() {
      const t = exchange('status')?.target;
      if (!t || t.scope === 'night' || t.owner !== owner) return;
      const store = t.scope === 'guest' ? guest : account;
      const next = quickTarget(store, owner, undefined, t.destination, Date.now(), false);
      if (!next || next.destination !== t.destination || (next.first && !t.first))
        retireDestination(t.destination);
      else exchange('update', { target: next, session: quickActivity(store.session()) });
    }
    const unsubscribe = [...new Set([guest, account])].map((store) => store.subscribe(invalidate));
    const foreground = () => active && AppState.currentState === 'active';
    async function drain(refreshSelected = false) {
      if (!foreground() || running) return;
      running = true;
      try {
        const taps = exchange('claim', { owner })?.taps ?? [];
        const checkedNights = new Set<string>();
        for (const tap of taps) {
          const t = tap.target;
          if (!foreground() || t.owner !== owner) continue;
          if (t.scope !== 'night') {
            const store = t.scope === 'guest' ? guest : account;
            if (store.getSnapshot().blocked) continue;
            try {
              if (importQuick(tap, owner, store)) {
                invalidate();
                ack(tap.id);
              }
            } catch {
              if (store.getSnapshot().issue) continue;
              ack(tap.id, 'Session changed');
              Alert.alert(
                'Quick Log changed',
                'The widget entry could not be added. Check your session.',
              );
            }
            continue;
          }
          if (!outbox?.current() || !client || !session || online === false) continue;
          const current = () => active && outbox.current() && AppState.currentState === 'active';
          try {
            checkedNights.add(t.destination);
            const readAt = Date.now();
            const fresh = await withRequestTimeout((signal) =>
              getNightSnapshot(actorClient(client, session.access_token, signal), t.destination),
            );
            if (!current()) return;
            const actor = fresh.members.find(
              (m) => m.id === fresh.currentMemberId && m.userId === owner,
            );
            const pending = outbox.store.getAll();
            syncNightDestination(fresh, pending, readAt);
            const logged =
              actor &&
              [...actor.drinkLogs, ...actor.waterLogs].find((log) => log.idempotencyKey === tap.id);
            if (logged) {
              ack(tap.id, 'Saved', liveReceipt(logged));
              continue;
            }
            if (pending.some((r) => r.idempotencyKey === tap.id)) {
              ack(tap.id, 'Check Entries');
              continue;
            }
            const record = replayNight(tap, owner, fresh, pending, Date.now());
            if (
              record &&
              !record.drinkSnapshot?.sharedBottleId &&
              record.status === 'needs_confirmation'
            ) {
              outbox.enqueue(record);
              ack(tap.id, 'Check Entries');
              Alert.alert('Confirm your entry', 'Review the warning in Entries before saving.');
              continue;
            }
            if (
              record &&
              !tap.review &&
              record.status !== 'needs_confirmation' &&
              !record.drinkSnapshot?.sharedBottleId
            ) {
              const sender = nativeLogSender(client, current, current, () => ({
                actorUserId: owner,
                accessToken: session.access_token,
              }));
              const result = await withRequestTimeout<DrinkLogResult | WaterLogResult>((signal) =>
                sender.send(record, signal),
              );
              if (!current()) return;
              if (result.status === 'created' || result.status === 'duplicate') {
                ack(tap.id, 'Saved', liveReceipt(result.log));
                continue;
              }
              if (result.status === 'temporarily_failed') continue;
              if (result.status === 'confirmation_required') {
                outbox.enqueue({
                  ...record,
                  status: 'needs_confirmation',
                  requiredWarnings: result.warnings,
                  lastError: result.message,
                });
                ack(tap.id, 'Check Entries');
                Alert.alert('Confirm your entry', 'Review the warning in Entries before saving.');
                continue;
              }
            }
            ack(tap.id, 'Check DWD');
            Alert.alert('Entry not saved', 'Review your current plan before logging again.', [
              { text: 'Close' },
              {
                text: 'Open night',
                onPress: () => {
                  if (current()) router.push(`/night/${t.destination}`);
                },
              },
            ]);
          } catch (error) {
            // A lost membership cannot recover on retry. Connection loss and token
            // expiry retain the same actor and UUID until sign-in or reconnection.
            if (current() && error instanceof Error && 'code' in error && error.code === '42501') {
              retireDestination(t.destination);
              ack(tap.id, 'Check DWD');
              Alert.alert('Night unavailable', 'Check your membership and entries in DWD.');
            }
          }
        }
        // Reconcile an already selected activity on foreground entry, including
        // nights ended on another device and journals saved by older versions.
        if (
          refreshSelected &&
          foreground() &&
          outbox?.current() &&
          client &&
          session &&
          online !== false
        ) {
          const status = exchange('status');
          const target = status?.target;
          if (
            status?.live &&
            target?.scope === 'night' &&
            target.owner === owner &&
            !checkedNights.has(target.destination)
          ) {
            try {
              const readAt = Date.now();
              const fresh = await withRequestTimeout((signal) =>
                getNightSnapshot(
                  actorClient(client, session.access_token, signal),
                  target.destination,
                ),
              );
              if (foreground() && outbox.current())
                syncNightDestination(outbox.withAccepted(fresh), outbox.store.getAll(), readAt);
            } catch (error) {
              if (
                foreground() &&
                outbox.current() &&
                error instanceof Error &&
                'code' in error &&
                error.code === '42501'
              )
                retireDestination(target.destination);
            }
          }
        }
      } finally {
        running = false;
      }
    }
    void drain(true);
    invalidate();
    const timer = setInterval(() => void drain(), 15000);
    const listener = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void drain(true);
        exchange('refresh');
      }
    });
    return () => {
      active = false;
      clearInterval(timer);
      listener.remove();
      unsubscribe.forEach((off) => off());
    };
  }, [ready, owner, client, session, outbox, online, router]);
}

export function widgetRoute(owner: string, key?: string, action?: string) {
  const status = exchange('status');
  const target = status?.target;
  if (!target || target.owner !== owner || target.expires <= Date.now())
    return owner === 'guest' ? '/quick-log' : '/';
  const current = key && key === status.key;
  if (target.scope === 'night') {
    const route = `/night/${target.destination}`;
    return current && (action === 'endNight' || action === 'leaveNight')
      ? `${route}?activityAction=${action}`
      : route;
  }
  if (current && action === 'finishSession') {
    const scope = target.scope === 'guest' ? 'guest' : 'account';
    return `/quick-log?scope=${scope}&activityFinish=${target.destination}`;
  }
  return target.scope === 'guest' ? '/quick-log?scope=guest' : '/quick-log';
}
