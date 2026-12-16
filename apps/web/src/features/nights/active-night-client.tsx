'use client';

import { Bell, Clock3, ListPlus, LogOut, Pencil, Share2, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  calculateEthanolGrams,
  calculatePlanTotal,
  canUserLogForMember,
  canGrantLogging,
  groupRoster,
  isNightAlertRelevant,
  determineNightTimeStatus,
  requiredMemberLogConfirmations,
  confirmationMessage,
  validateProspectivePlan,
  quickMainDrink,
  type CustomDrinkInput,
  type MemberSnapshot,
  type NightSnapshot,
  type NotificationPreferences,
  type PlanSetupMode,
} from '@dwd/core';
import type { PendingDrinkLog } from '@dwd/contracts';
import { TimedNotice } from '@/components/feedback/timed-notice';
import { withPendingDrinks } from './logged-drinks';
import { memberNotices } from './member-notices';
import { Button } from '@/components/ui/button';
import { Card, Eyebrow } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { TonightView, ParticipantCard, ParticipantSwitcher, DrinkChooser } from './night-content';
import { NightFrame } from './night-frame';
import { EmergencyPanel } from '@/features/alerts/emergency-panel';
import { NightContentControls } from '@/features/support/content-controls';
import { deleteActivityAction } from '@/features/drink-logging/actions';
import { ShareInviteDialog } from '@/features/invites/share-invite-dialog';
import { createBrowserOutbox, type BrowserOutboxBundle } from '@/features/offline/browser-outbox';
import type { SyncOutcome } from '@/features/offline/outbox';
import {
  PlanEditor,
  draftItemsFromPlan,
  materializePlanDraft,
  type PlanDraftItem,
} from '@/features/plans/plan-editor';
import { MemoryPrompt } from '@/features/photos/memory-prompt';
import { NotificationInbox } from '@/features/notifications/notification-inbox';
import { sendCheckInAction } from '@/features/notifications/actions';
import {
  addGuestAction,
  setLoggingAccessAction,
  endNightAction,
  extendNightAction,
  getNightSnapshotAction,
  leaveNightAction,
  removeGuestAction,
  replacePlanAction,
} from './actions';
import { NightRealtimeProvider, useRealtimeStatus } from '@/providers/realtime-provider';
import { useConnection } from '@/providers/connection-provider';
import { ActiveReminderControls } from '@/features/notifications/active-reminder-controls';
import {
  availableBottles,
  BottleJoinPrompt,
  BottleLauncher,
  BottleShelf,
} from '@/features/bottles/bottle-shelf';
import { useBottleInvitations } from '@/features/bottles/use-bottle-invitations';

import { LinkedControls, type LinkedQuickControls } from '@/features/quick-log/linked-controls';
import { QuickNightReturnLink } from '@/features/quick-log/night-return-link';

type Segment = 'tonight' | 'group' | 'more';
type ActivityKind = 'alcohol' | 'water';

interface DrinkDraft {
  member: MemberSnapshot;
  planItemId?: string;
  drinkSnapshot?: CustomDrinkInput;
  customDrink?: CustomDrinkInput;
  consumedAt: string;
  idempotencyKey: string;
  pendingKey?: string;
  warnings?: Array<'plan_exceeded' | 'after_end'>;
}

interface UndoTarget {
  id: string;
  kind: ActivityKind;
  memberId: string;
  memberName: string;
}

export function ActiveNightClient({
  openBottlesInitially = false,
  initialSnapshot,
  openInviteInitially,
  setupPlanInitially,
  fastInitially,
  initialNotificationPreferences,
  quickSession,
}: {
  openBottlesInitially?: boolean;
  initialSnapshot: NightSnapshot;
  openInviteInitially: boolean;
  setupPlanInitially: boolean;
  fastInitially: 'drink' | 'chaser' | null;
  initialNotificationPreferences?: NotificationPreferences;
  quickSession?: LinkedQuickControls;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const router = useRouter();
  const refresh = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const result = await getNightSnapshotAction(snapshot.night.id);
      if (!result.ok) return;
      setSnapshot(result.data);
      if (result.data.night.status === 'ended' && !quickSession) {
        router.replace(`/night/${result.data.night.id}/summary`);
      }
    } catch {
      // Keep the last snapshot through transport failures. Reconnect/focus and
      // the visible-page reconciliation timer retry without losing local work.
    }
  }, [router, snapshot.night.id, quickSession]);

  return (
    <NightRealtimeProvider
      nightId={snapshot.night.id}
      memberIds={snapshot.members.map((member) => member.id)}
      onInvalidate={refresh}
    >
      <ActiveNightView
        openBottlesInitially={openBottlesInitially}
        snapshot={snapshot}
        setSnapshot={setSnapshot}
        refresh={refresh}
        openInviteInitially={openInviteInitially}
        setupPlanInitially={setupPlanInitially}
        fastInitially={fastInitially}
        {...(initialNotificationPreferences ? { initialNotificationPreferences } : {})}
        {...(quickSession ? { quickSession } : {})}
      />
    </NightRealtimeProvider>
  );
}

function ActiveNightView({
  openBottlesInitially,
  snapshot,
  setSnapshot,
  refresh,
  openInviteInitially,
  setupPlanInitially,
  fastInitially,
  initialNotificationPreferences,
  quickSession,
}: {
  openBottlesInitially: boolean;
  snapshot: NightSnapshot;
  setSnapshot: (snapshot: NightSnapshot) => void;
  refresh: () => Promise<void>;
  openInviteInitially: boolean;
  setupPlanInitially: boolean;
  fastInitially: 'drink' | 'chaser' | null;
  initialNotificationPreferences?: NotificationPreferences;
  quickSession?: LinkedQuickControls;
}) {
  const router = useRouter();
  const realtimeStatus = useRealtimeStatus();
  const { online, activityVersion } = useConnection();
  const [{ store, outbox }] = useState<BrowserOutboxBundle>(createBrowserOutbox);
  const [segment, setSegment] = useState<Segment>('tonight');
  const [now, setNow] = useState(() => new Date());
  const currentMember = snapshot.members.find((member) => member.id === snapshot.currentMemberId);
  if (currentMember === undefined) throw new Error('Current membership is missing.');
  const isHost = snapshot.night.hostUserId === snapshot.currentUserId;
  const loggableMembers = snapshot.members.filter((targetMember) =>
    canUserLogForMember({
      actorUserId: snapshot.currentUserId,
      actorMembership: currentMember,
      targetMember,
      night: snapshot.night,
    }),
  );
  const [permission, setPermission] = useState<MemberSnapshot | null>(null);
  const [permissionError, setPermissionError] = useState('');
  const canEdit = (member: MemberSnapshot) =>
    member.id === snapshot.currentMemberId ||
    (member.memberType === 'guest' && member.managedByUserId === snapshot.currentUserId);
  // Wait for the saved participant before accepting taps on the server-rendered log.
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const restoredSelectionFor = useRef<string | null>(null);
  const effectiveSelectedMemberId =
    selectedMemberId && loggableMembers.some((member) => member.id === selectedMemberId)
      ? selectedMemberId
      : snapshot.currentMemberId;
  const selectedMember =
    (quickSession
      ? currentMember
      : loggableMembers.find((member) => member.id === effectiveSelectedMemberId)) ?? currentMember;
  const delegated = !canEdit(selectedMember);
  const invitations = useBottleInvitations(snapshot, selectedMember);
  const mainBottle = snapshot.sharedBottles?.find(
    (bottle) => bottle.id === quickMainDrink(selectedMember)?.sharedBottleId,
  );
  const [inviteOpen, setInviteOpen] = useState(false);
  const [bottlesOpen, setBottlesOpen] = useState(openBottlesInitially);
  const [bottlePlanReturn, setBottlePlanReturn] = useState<MemberSnapshot | null>(null);
  const bottleMember = bottlePlanReturn
    ? (snapshot.members.find((member) => member.id === bottlePlanReturn.id) ?? selectedMember)
    : delegated
      ? currentMember
      : selectedMember;
  const bottleCount = (snapshot.sharedBottles ?? []).filter(
    (bottle) =>
      !bottle.closedAt &&
      (bottle.access === 'everyone' || bottle.allowedMemberIds.includes(bottleMember.id)),
  ).length;
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [drinkChooser, setDrinkChooser] = useState<MemberSnapshot | null>(null);
  const [confirmation, setConfirmation] = useState<DrinkDraft | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planMember, setPlanMember] = useState<MemberSnapshot | null>(
    setupPlanInitially &&
      currentMember.planSetupCompletedAt === null &&
      !availableBottles(snapshot, currentMember.id).some(
        (bottle) =>
          !bottle.closedAt &&
          bottle.remainingMl > 0 &&
          !currentMember.planItems.some((item) => item.sharedBottleId === bottle.id),
      )
      ? currentMember
      : null,
  );
  const [planDraft, setPlanDraft] = useState<PlanDraftItem[]>(() =>
    draftItemsFromPlan(currentMember.planItems),
  );
  const [planMode, setPlanMode] = useState<PlanSetupMode>(
    currentMember.planSetupCompletedAt === null
      ? 'unselected'
      : currentMember.planItems.length === 0
        ? 'water_only'
        : 'drinks',
  );
  const [guestOpen, setGuestOpen] = useState(false);
  const [guestToRemove, setGuestToRemove] = useState<MemberSnapshot | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPlan, setGuestPlan] = useState<PlanDraftItem[]>([]);
  const [guestPlanMode, setGuestPlanMode] = useState<PlanSetupMode>('unselected');
  const [guestRequestKey, setGuestRequestKey] = useState(() => crypto.randomUUID());
  const [catchUpOpen, setCatchUpOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [overdueDismissedFor, setOverdueDismissedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; id: number } | null>(null);
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(() => new Set());
  const dismissAlert = (id: string) => setDismissedAlerts((previous) => new Set(previous).add(id));
  const noticeSequence = useRef(0);
  const [undoTarget, setUndoTarget] = useState<UndoTarget | null>(null);
  const setMessage = useCallback(
    (text: string | null) => {
      setNotice(text === null ? null : { text, id: ++noticeSequence.current });
      setUndoTarget(null);
    },
    [setNotice, setUndoTarget],
  );
  const [pendingLogs, setPendingLogs] = useState<PendingDrinkLog[]>([]);
  const [checkInStates, setCheckInStates] = useState<
    Record<string, 'idle' | 'sending' | 'sent' | 'error'>
  >({});
  const checkInInFlight = useRef(new Set<string>());
  const checkInKeys = useRef(new Map<string, string>());
  const activityInFlight = useRef(false);
  const planSaveInFlight = useRef(false);
  const guestAddInFlight = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (restoredSelectionFor.current === snapshot.night.id) return;
    restoredSelectionFor.current = snapshot.night.id;
    const key = `dwd:selected-member:${snapshot.night.id}`;
    let restoredId = snapshot.currentMemberId;
    try {
      const stored = localStorage.getItem(key);
      if (
        stored &&
        loggableMembers.some((member) => member.id === stored && member.memberType === 'guest')
      ) {
        restoredId = stored;
      }
    } catch {
      // The current account remains the safe default.
    }
    queueMicrotask(() => setSelectedMemberId(restoredId));
  }, [loggableMembers, snapshot.night.id, snapshot.currentMemberId]);

  useEffect(() => {
    if (!selectedMemberId) return;
    try {
      localStorage.setItem(`dwd:selected-member:${snapshot.night.id}`, effectiveSelectedMemberId);
    } catch {
      // Selection still persists for this mounted night.
    }
  }, [effectiveSelectedMemberId, selectedMemberId, snapshot.night.id]);

  useEffect(() => {
    if ('setAppBadge' in navigator) void navigator.setAppBadge(1).catch(() => undefined);
    return () => {
      if ('clearAppBadge' in navigator) void navigator.clearAppBadge().catch(() => undefined);
    };
  }, [snapshot.night.id]);

  useEffect(() => {
    // New logs must affect pace and alert windows immediately, between clock ticks.
    queueMicrotask(() => setNow(new Date()));
  }, [snapshot, pendingLogs]);

  useEffect(() => {
    if (!openInviteInitially || !isHost) return;
    const key = `dwd-invite:${snapshot.night.id}`;
    const inviteErrorKey = `dwd-invite-error:${snapshot.night.id}`;
    let stored: string | null = null;
    let inviteError: string | null = null;
    try {
      stored = sessionStorage.getItem(key);
      inviteError = sessionStorage.getItem(inviteErrorKey);
      sessionStorage.removeItem(key);
      sessionStorage.removeItem(inviteErrorKey);
    } catch {
      /* A new invite can still be created when browser storage is unavailable. */
    }
    queueMicrotask(() => {
      if (stored !== null) setInviteUrl(stored);
      if (inviteError !== null) setMessage(inviteError);
      setInviteOpen(true);
    });
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [isHost, openInviteInitially, router, snapshot.night.id, setMessage]);

  useEffect(() => {
    if (!openBottlesInitially) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('bottles');
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [openBottlesInitially, router]);

  useEffect(() => {
    if (!setupPlanInitially) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('setup')) return;
    url.searchParams.delete('setup');
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [router, setupPlanInitially]);

  useEffect(() => {
    if (fastInitially === null) return;
    const timer = window.setTimeout(() => {
      setSegment('tonight');
      setMessage(
        fastInitially === 'drink'
          ? `Ready to log a drink for ${selectedMember.displayName}.`
          : `Ready to log a chaser for ${selectedMember.displayName}.`,
      );
      const control = document.querySelector<HTMLElement>(`[data-fast-log="${fastInitially}"]`);
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const url = new URL(window.location.href);
      url.searchParams.delete('fast');
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [fastInitially, router, selectedMember.displayName, setMessage]);

  const loadPending = useCallback(async () => {
    const records = await store.getAll();
    setPendingLogs(
      records.filter(
        (record) =>
          record.nightId === snapshot.night.id && record.actorUserId === snapshot.currentUserId,
      ),
    );
  }, [snapshot.currentUserId, snapshot.night.id, store]);

  useEffect(() => {
    let active = true;
    const synchronize = async () => {
      const outcomes = online
        ? await outbox.retryAll(
            (record) =>
              record.nightId === snapshot.night.id && record.actorUserId === snapshot.currentUserId,
          )
        : [];
      if (!active) return;
      await loadPending();
      if (outcomes.some((outcome) => outcome.status === 'synced')) await refresh();
    };
    void synchronize().catch(() => {
      if (active) setMessage('Pending entries could not refresh. Retry when connected.');
    });
    return () => {
      active = false;
    };
  }, [
    activityVersion,
    loadPending,
    online,
    outbox,
    refresh,
    snapshot.currentUserId,
    snapshot.night.id,
    setMessage,
  ]);

  const timeStatus = determineNightTimeStatus(snapshot.night, now);
  const anotherDialogOpen =
    permission !== null ||
    bottlesOpen ||
    inviteOpen ||
    drinkChooser !== null ||
    confirmation !== null ||
    planMember !== null ||
    guestOpen ||
    catchUpOpen ||
    guestToRemove !== null ||
    emergencyOpen ||
    endOpen ||
    leaveOpen;
  const overdueOpen =
    !quickSession &&
    timeStatus === 'overdue' &&
    overdueDismissedFor !== snapshot.night.endsAt &&
    !anotherDialogOpen;
  const lastBottleTrackingView = useRef<string | null>(null);
  useEffect(() => {
    if (
      !mainBottle ||
      segment !== 'tonight' ||
      anotherDialogOpen ||
      overdueOpen ||
      invitations.next
    )
      return;
    const key = `${selectedMember.id}:${mainBottle.id}`;
    if (lastBottleTrackingView.current === key) return;
    const frame = requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>('[data-bottle-tracking]');
      if (card) {
        lastBottleTrackingView.current = key;
        card.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [mainBottle, selectedMember.id, segment, anotherDialogOpen, overdueOpen, invitations.next]);
  const remainingText = formatRemaining(snapshot.night.endsAt, now);
  const canonicalIdempotencyKeys = new Set(
    snapshot.members.flatMap((member) => [
      ...member.drinkLogs.map((log) => log.idempotencyKey),
      ...member.waterLogs.map((log) => log.idempotencyKey),
    ]),
  );
  const optimisticLogs = pendingLogs.filter(
    (record) => !canonicalIdempotencyKeys.has(record.idempotencyKey),
  );

  function visibleAlerts(member: MemberSnapshot) {
    const logs = withPendingDrinks(member, optimisticLogs);
    const personal =
      member.id === snapshot.currentMemberId || member.managedByUserId === snapshot.currentUserId;
    const alerts = personal
      ? [
          ...snapshot.alerts.filter((alert) => alert.type === 'group_check_in'),
          ...memberNotices(member, logs, now),
        ]
      : snapshot.alerts;
    return alerts.filter(
      (alert) =>
        alert.nightMemberId === member.id &&
        !dismissedAlerts.has(alert.id) &&
        isNightAlertRelevant(alert, logs, calculatePlanTotal(member.planItems), now),
    );
  }

  async function submitDrink(draft: DrinkDraft, acknowledge = false) {
    if (!loggableMembers.some((member) => member.id === draft.member.id)) {
      setDrinkChooser(null);
      setConfirmation(null);
      setMessage('You can no longer log for this person.');
      return;
    }
    if (activityInFlight.current) return;
    activityInFlight.current = true;
    if (acknowledge && draft.pendingKey !== undefined) {
      setBusy(true);
      try {
        const stored = (await store.getAll()).find(
          (record) => record.idempotencyKey === draft.pendingKey,
        );
        if (stored === undefined) {
          setMessage('That pending entry is no longer on this device.');
          return;
        }
        const outcome = await outbox.confirmAndRetry(draft.pendingKey, draft.warnings ?? []);
        await loadPending();
        await handleSyncOutcome(outcome, stored);
      } catch {
        setMessage('The entry remains saved on this device. Retry when you are online.');
      } finally {
        setBusy(false);
        activityInFlight.current = false;
      }
      return;
    }
    const planItem =
      draft.planItemId === undefined
        ? undefined
        : draft.member.planItems.find((item) => item.id === draft.planItemId);
    const drinkValues = draft.customDrink ?? planItem ?? draft.drinkSnapshot;
    if (drinkValues === undefined) {
      setMessage('That plan item is no longer available. Choose another drink.');
      activityInFlight.current = false;
      return;
    }
    if (drinkValues.sharedBottleId && !online) {
      setMessage('Go online to log from a shared bottle so we can check what’s left.');
      activityInFlight.current = false;
      return;
    }
    if (drinkValues.sharedBottleId) {
      const bottle = snapshot.sharedBottles?.find((item) => item.id === drinkValues.sharedBottleId);
      if (!bottle || bottle.closedAt || !bottle.joinedMemberIds.includes(draft.member.id)) {
        setMessage(
          'This bottle is no longer available. Choose another bottle or adjust your plan.',
        );
        activityInFlight.current = false;
        return;
      }
      if (drinkValues.volumeMl > bottle.remainingMl) {
        setMessage(`Only ${bottle.remainingMl} ml is left. Use Adjust to choose a smaller drink.`);
        activityInFlight.current = false;
        return;
      }
    }

    let previewWarnings: Array<'plan_exceeded' | 'after_end'>;
    try {
      const member =
        snapshot.members.find((member) => member.id === draft.member.id) ?? draft.member;
      previewWarnings = requiredMemberLogConfirmations(
        member,
        withPendingDrinks(member, optimisticLogs),
        calculateEthanolGrams(drinkValues.volumeMl, drinkValues.abvPercent),
        Date.parse(draft.consumedAt) > Date.parse(snapshot.night.endsAt),
      );
    } catch {
      setMessage('Check the drink size and strength before logging.');
      activityInFlight.current = false;
      return;
    }
    const warnings = [...new Set([...(draft.warnings ?? []), ...previewWarnings])];
    if (!acknowledge && warnings.length > 0) {
      setBottlesOpen(false);
      setDrinkChooser(null);
      setConfirmation({ ...draft, warnings });
      activityInFlight.current = false;
      return;
    }

    const record: PendingDrinkLog = {
      idempotencyKey: draft.idempotencyKey,
      kind: 'alcohol',
      actorUserId: snapshot.currentUserId,
      nightId: snapshot.night.id,
      nightMemberId: draft.member.id,
      memberDisplayName: draft.member.displayName,
      ...(draft.planItemId === undefined
        ? {}
        : { planItemId: draft.planItemId, planItemLabel: planItem?.label ?? drinkValues.label }),
      drinkSnapshot: {
        ...(drinkValues.sharedBottleId ? { sharedBottleId: drinkValues.sharedBottleId } : {}),
        label: drinkValues.label,
        category: drinkValues.category,
        volumeMl: drinkValues.volumeMl,
        abvPercent: drinkValues.abvPercent,
      },
      ...(draft.customDrink === undefined ? {} : { customDrink: draft.customDrink }),
      consumedAt: draft.consumedAt,
      status: 'pending',
      retryCount: 0,
      requiredWarnings: warnings,
      acknowledgePlanExceeded: acknowledge && warnings.includes('plan_exceeded'),
      acknowledgeAfterEnd: acknowledge && warnings.includes('after_end'),
      createdLocallyAt: new Date().toISOString(),
    };

    setBusy(true);
    try {
      const outcome = await outbox.enqueue(record, online);
      await loadPending();
      await handleSyncOutcome(outcome, record);
    } catch {
      setMessage(
        'This entry could not be saved on this device. Try again, or check that your browser allows this site to save data.',
      );
    } finally {
      setBusy(false);
      activityInFlight.current = false;
    }
  }

  async function handleSyncOutcome(outcome: SyncOutcome, record: PendingDrinkLog) {
    if (outcome.status === 'synced') {
      setDrinkChooser(null);
      setConfirmation(null);
      if (record.kind === 'alcohol' && 'labelSnapshot' in outcome.result.log) {
        setMessage(
          bottlesOpen
            ? null
            : `${record.memberDisplayName}: ${outcome.result.log.labelSnapshot} logged.`,
        );
        setUndoTarget({
          id: outcome.result.log.id,
          kind: 'alcohol',
          memberId: record.nightMemberId,
          memberName: record.memberDisplayName,
        });
      } else {
        setMessage(`${record.memberDisplayName}: chaser logged.`);
        setUndoTarget({
          id: outcome.result.log.id,
          kind: 'water',
          memberId: record.nightMemberId,
          memberName: record.memberDisplayName,
        });
      }
      try {
        if ('vibrate' in navigator) navigator.vibrate(35);
        await refresh();
      } catch {
        setMessage(
          `${record.memberDisplayName}: ${record.kind === 'water' ? 'chaser' : 'drink'} saved. Refresh to update this night.`,
        );
      }
      return;
    }
    if (outcome.status === 'needs_confirmation') {
      setBottlesOpen(false);
      const member = snapshot.members.find((item) => item.id === record.nightMemberId);
      if (member !== undefined && record.kind === 'alcohol') {
        setDrinkChooser(null);
        setConfirmation({
          member,
          ...(record.planItemId === undefined ? {} : { planItemId: record.planItemId }),
          ...(record.drinkSnapshot === undefined ? {} : { drinkSnapshot: record.drinkSnapshot }),
          ...(record.customDrink === undefined ? {} : { customDrink: record.customDrink }),
          consumedAt: record.consumedAt,
          idempotencyKey: record.idempotencyKey,
          pendingKey: record.idempotencyKey,
          warnings: outcome.warnings,
        });
      }
      setMessage('Review this warning before saving the entry.');
      return;
    }
    if (outcome.status === 'skipped') {
      setDrinkChooser(null);
      setConfirmation(null);
      setUndoTarget(null);
      setMessage(
        `${record.memberDisplayName}: ${record.kind === 'water' ? 'chaser' : 'drink'} saved on this device until you are back online.`,
      );
      return;
    }
    setMessage(outcome.message);
  }

  function logPlanned(member: MemberSnapshot, planItemId: string) {
    const item = member.planItems.find((entry) => entry.id === planItemId);
    void submitDrink({
      member,
      planItemId,
      // A just-saved plan may be a fraction ahead of this device's clock.
      consumedAt: new Date(
        Math.max(new Date().getTime(), (Date.parse(item?.createdAt ?? '') || 0) + 1),
      ).toISOString(),
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function quickLog(member: MemberSnapshot) {
    const active = member.planItems.filter((item) => !item.archivedAt);
    const quick = active.find((item) => item.isQuickLog) ?? active[0];
    if (quick === undefined) {
      editPlan(member);
      return;
    }
    logPlanned(member, quick.id);
  }

  async function logWater(member: MemberSnapshot, consumedAt = new Date().toISOString()) {
    if (activityInFlight.current) return;
    activityInFlight.current = true;
    const record: PendingDrinkLog = {
      idempotencyKey: crypto.randomUUID(),
      kind: 'water',
      actorUserId: snapshot.currentUserId,
      nightId: snapshot.night.id,
      nightMemberId: member.id,
      memberDisplayName: member.displayName,
      consumedAt,
      status: 'pending',
      retryCount: 0,
      acknowledgePlanExceeded: false,
      acknowledgeAfterEnd: false,
      createdLocallyAt: new Date().toISOString(),
    };
    setBusy(true);
    try {
      const outcome = await outbox.enqueue(record, online);
      await loadPending();
      await handleSyncOutcome(outcome, record);
    } catch {
      setMessage('This chaser entry could not be saved on this device.');
    } finally {
      setBusy(false);
      activityInFlight.current = false;
    }
  }

  async function undo(member: MemberSnapshot, explicit: UndoTarget | null = null) {
    if (activityInFlight.current) return;
    activityInFlight.current = true;
    const local = optimisticLogs
      .filter((record) => record.nightMemberId === member.id)
      .sort((a, b) => Date.parse(b.createdLocallyAt) - Date.parse(a.createdLocallyAt))[0];
    if (explicit === null && local !== undefined) {
      setBusy(true);
      let result: Awaited<ReturnType<typeof outbox.undo>>;
      try {
        result = await outbox.undo(local.idempotencyKey);
        await loadPending();
      } catch {
        setMessage('That pending entry could not be changed. Retry when you are online.');
        return;
      } finally {
        setBusy(false);
        activityInFlight.current = false;
      }
      if (result === 'server_deleted') await refresh();
      setMessage(
        result === 'not_found'
          ? `That ${local.kind === 'alcohol' ? 'drink' : 'chaser'} entry could not be undone.`
          : `${member.displayName}: unsaved ${local.kind === 'alcohol' ? 'drink' : 'chaser'} entry undone.`,
      );
      return;
    }
    const target =
      explicit ?? latestActivity(member, canEdit(member) ? undefined : snapshot.currentUserId);
    if (target === null) {
      setMessage(`Nothing recent to undo for ${member.displayName}.`);
      activityInFlight.current = false;
      return;
    }
    setBusy(true);
    let result: Awaited<ReturnType<typeof deleteActivityAction>>;
    try {
      result = await deleteActivityAction({ logId: target.id, kind: target.kind });
    } finally {
      setBusy(false);
      activityInFlight.current = false;
    }
    if (result.ok) {
      setMessage(
        `${member.displayName}: last ${target.kind === 'alcohol' ? 'drink' : 'chaser'} entry undone.`,
      );
      setUndoTarget(null);
      await refresh();
    } else setMessage(result.error);
  }

  function editPlan(member: MemberSnapshot) {
    if (!canEdit(member)) return;
    setPlanError(null);
    setPlanMember(member);
    setPlanDraft(draftItemsFromPlan(member.planItems));
    setPlanMode(
      member.planSetupCompletedAt === null
        ? 'unselected'
        : member.planItems.length === 0
          ? 'water_only'
          : 'drinks',
    );
  }

  async function savePlan() {
    if (planMember === null || planSaveInFlight.current) return;
    const materialized = materializePlanDraft(planMode, planDraft);
    if (!materialized.success) {
      setPlanError(materialized.message);
      return;
    }
    const prospective = validateProspectivePlan(materialized.data, planMember.drinkLogs);
    if (!prospective.valid) {
      setPlanError('Your adjusted plan must cover the drinks already logged.');
      return;
    }
    planSaveInFlight.current = true;
    setBusy(true);
    try {
      const result = await replacePlanAction({
        memberId: planMember.id,
        items: materialized.data,
        expectedRevision: planMember.planRevision,
      });
      if (result.ok) {
        setSnapshot(result.data);
        setPlanMember(null);
        setMessage(`${planMember.displayName}: plan saved.`);
      } else setPlanError(result.error);
    } catch {
      setPlanError('Couldn’t save. Your draft is here. Try again when connected.');
    } finally {
      setBusy(false);
      planSaveInFlight.current = false;
    }
  }

  async function addGuest() {
    if (guestAddInFlight.current) return;
    const materialized = materializePlanDraft(guestPlanMode, guestPlan);
    if (!materialized.success) {
      setMessage(materialized.message);
      return;
    }
    guestAddInFlight.current = true;
    setBusy(true);
    try {
      const result = await addGuestAction({
        nightId: snapshot.night.id,
        requestKey: guestRequestKey,
        guest: { displayName: guestName, planItems: materialized.data },
      });
      if (result.ok) {
        setSnapshot(result.data);
        setGuestOpen(false);
        setGuestName('');
        setGuestPlan([]);
        setGuestPlanMode('unselected');
        setGuestRequestKey(crypto.randomUUID());
        const added = result.data.members.find(
          (member) =>
            member.managedByUserId === snapshot.currentUserId &&
            !snapshot.members.some((existing) => existing.id === member.id),
        );
        if (added) setSelectedMemberId(added.id);
        setMessage('Person added. You can log for them now.');
      } else setMessage(result.error);
    } catch {
      setMessage('Could not confirm whether the person was added. Retry safely when connected.');
    } finally {
      setBusy(false);
      guestAddInFlight.current = false;
    }
  }

  async function removeGuest() {
    if (guestToRemove === null) return;
    setBusy(true);
    const result = await removeGuestAction({ memberId: guestToRemove.id });
    setBusy(false);
    if (result.ok) {
      setSnapshot(result.data);
      setMessage(
        `${guestToRemove.displayName} was removed. Their past entries are still in the summary.`,
      );
      setGuestToRemove(null);
    } else setMessage(result.error);
  }

  async function changePermission(member: MemberSnapshot) {
    if (busy) return;
    const allow = !member.canLogForMe;
    setBusy(true);
    setPermissionError('');
    try {
      const result = await setLoggingAccessAction(snapshot.currentMemberId, member.id, allow);
      if (!result.ok) {
        setPermissionError(result.error);
        return;
      }
      setSnapshot(result.data);
      setPermission(null);
      setMessage(
        allow
          ? `${member.displayName} can now log for you.`
          : `${member.displayName} can no longer log for you.`,
      );
    } catch {
      setPermissionError('Couldn’t confirm the change. Refresh the group and try again.');
    } finally {
      setBusy(false);
    }
  }

  function showSegment(next: Segment) {
    setMessage(null);
    setSegment(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function extend() {
    setBusy(true);
    const result = await extendNightAction({ nightId: snapshot.night.id, minutes: 30 });
    setBusy(false);
    if (result.ok) {
      setSnapshot(result.data);
      setOverdueDismissedFor(result.data.night.endsAt);
      setMessage('End time extended by 30 minutes.');
    } else setMessage(result.error);
  }

  async function end() {
    setBusy(true);
    try {
      const result = await endNightAction({ nightId: snapshot.night.id });
      if (result.ok) {
        if ('clearAppBadge' in navigator) void navigator.clearAppBadge().catch(() => undefined);
        if (quickSession) {
          quickSession.onFinish();
          setEndOpen(false);
          await refresh();
        } else router.replace(`/night/${snapshot.night.id}/summary`);
      } else setMessage(result.error);
    } catch {
      setMessage('Couldn’t end the night. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setBusy(true);
    try {
      const result = await leaveNightAction({ nightId: snapshot.night.id });
      if (result.ok) router.replace('/home');
      else setMessage(result.error);
    } catch {
      setMessage('Couldn’t leave the night. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function retryPending(record: PendingDrinkLog) {
    if (activityInFlight.current) return;
    activityInFlight.current = true;
    setBusy(true);
    try {
      const outcome = await outbox.syncOne(record.idempotencyKey, true);
      await loadPending();
      await handleSyncOutcome(outcome, record);
    } catch {
      setMessage('This entry remains on this device. Retry when you are online.');
    } finally {
      setBusy(false);
      activityInFlight.current = false;
    }
  }

  function reviewPending(record: PendingDrinkLog) {
    const member = snapshot.members.find((item) => item.id === record.nightMemberId);
    if (member === undefined || record.kind !== 'alcohol') return;
    setConfirmation({
      member,
      ...(record.planItemId === undefined ? {} : { planItemId: record.planItemId }),
      ...(record.drinkSnapshot === undefined ? {} : { drinkSnapshot: record.drinkSnapshot }),
      ...(record.customDrink === undefined ? {} : { customDrink: record.customDrink }),
      consumedAt: record.consumedAt,
      idempotencyKey: record.idempotencyKey,
      pendingKey: record.idempotencyKey,
      warnings: record.requiredWarnings ?? [],
    });
  }

  async function removePending(record: PendingDrinkLog) {
    await outbox.remove(record.idempotencyKey);
    await loadPending();
    setMessage('Unsaved entry removed from this device.');
  }

  async function checkIn(member: MemberSnapshot) {
    if (member.id === snapshot.currentMemberId || member.leftAt !== null) return;
    if (!online) {
      setMessage('Check-in needs a live connection. Try again when you are online.');
      return;
    }
    if (checkInInFlight.current.has(member.id)) return;
    checkInInFlight.current.add(member.id);
    setCheckInStates((current) => ({ ...current, [member.id]: 'sending' }));
    try {
      const requestKey = checkInKeys.current.get(member.id) ?? crypto.randomUUID();
      checkInKeys.current.set(member.id, requestKey);
      const result = await sendCheckInAction({
        nightId: snapshot.night.id,
        targetMemberId: member.id,
        requestKey,
      });
      if (!result.ok) {
        setCheckInStates((current) => ({ ...current, [member.id]: 'error' }));
        setMessage(result.error);
      } else if (result.data.status === 'cooldown') {
        setCheckInStates((current) => ({ ...current, [member.id]: 'error' }));
        setMessage(result.data.message);
      } else {
        setCheckInStates((current) => ({ ...current, [member.id]: 'sent' }));
        setMessage(result.data.message || `Check-in sent to ${member.displayName}.`);
        checkInKeys.current.delete(member.id);
      }
    } catch {
      setCheckInStates((current) => ({ ...current, [member.id]: 'error' }));
      setMessage('Check-in could not be sent. Retry when connected.');
    } finally {
      checkInInFlight.current.delete(member.id);
    }
  }

  async function catchUp(drinks: number, chasers: number, minutesAgo: number, recordedAt: Date) {
    if (activityInFlight.current) return;
    const quick =
      selectedMember.planItems.find((item) => item.isQuickLog) ?? selectedMember.planItems[0];
    const quickCreatedAt = quick === undefined ? 0 : Date.parse(quick.createdAt);
    const setupAt = Date.parse(selectedMember.planSetupCompletedAt ?? '');
    const initialPlanFloor =
      Number.isFinite(setupAt) && Math.abs(quickCreatedAt - setupAt) <= 1_000 ? quickCreatedAt : 0;
    const earliest = Math.max(
      Date.parse(snapshot.night.startsAt),
      Date.parse(selectedMember.joinedAt),
      initialPlanFloor,
    );
    // PostgreSQL retains microseconds; Date.parse truncates them. Round the
    // lower boundary up so catch-up never falls just before joining/plan setup.
    const consumedAt = new Date(
      Math.max(earliest + 1, recordedAt.getTime() - minutesAgo * 60_000),
    ).toISOString();
    if (drinks > 0 && quick === undefined) {
      setCatchUpOpen(false);
      editPlan(selectedMember);
      setMessage(`Set ${selectedMember.displayName}'s plan before adding missed drinks.`);
      return;
    }
    activityInFlight.current = true;
    setBusy(true);
    const projectedLogs = withPendingDrinks(selectedMember, optimisticLogs).map((log) => ({
      ethanolGrams: log.ethanolGrams,
      deletedAt: log.deletedAt,
    }));
    const records: PendingDrinkLog[] = Array.from({ length: drinks + chasers }, (_, index) => {
      const drink =
        index < drinks && quick !== undefined
          ? {
              label: quick.label,
              category: quick.category,
              volumeMl: quick.volumeMl,
              abvPercent: quick.abvPercent,
            }
          : undefined;
      const warnings = drink
        ? requiredMemberLogConfirmations(
            selectedMember,
            projectedLogs,
            calculateEthanolGrams(drink.volumeMl, drink.abvPercent),
            Date.parse(consumedAt) > Date.parse(snapshot.night.endsAt),
          )
        : [];
      if (drink)
        projectedLogs.push({
          ethanolGrams: calculateEthanolGrams(drink.volumeMl, drink.abvPercent),
          deletedAt: null,
        });
      return {
        idempotencyKey: crypto.randomUUID(),
        kind: drink ? 'alcohol' : 'water',
        actorUserId: snapshot.currentUserId,
        nightId: snapshot.night.id,
        nightMemberId: selectedMember.id,
        memberDisplayName: selectedMember.displayName,
        ...(drink ? { customDrink: drink, drinkSnapshot: drink } : {}),
        consumedAt,
        createdLocallyAt: recordedAt.toISOString(),
        status: warnings.length ? 'needs_confirmation' : 'pending',
        ...(warnings.length
          ? { requiredWarnings: warnings, lastError: confirmationMessage(warnings) }
          : {}),
        retryCount: 0,
        acknowledgePlanExceeded: false,
        acknowledgeAfterEnd: false,
      };
    });
    let saved = 0;
    try {
      // Persist every entry before sending any of them. Warnings stay in the
      // existing outbox for individual review instead of replacing a dialog.
      for (const record of records) {
        await outbox.enqueue(record, false);
        saved++;
      }
      if (online) {
        for (const record of records) await outbox.syncOne(record.idempotencyKey);
      }
      await loadPending();
      await refresh();
      setCatchUpOpen(false);
      setMessage(
        `${selectedMember.displayName}: ${saved} entries saved. Review any pending entries below.`,
      );
    } catch {
      setCatchUpOpen(false);
      setMessage(
        `${saved} of ${records.length} entries saved on this device. Check pending entries before adding the rest.`,
      );
      await loadPending().catch(() => undefined);
    } finally {
      setBusy(false);
      activityInFlight.current = false;
    }
  }

  return (
    <NightFrame
      compact={Boolean(quickSession)}
      snapshot={snapshot}
      segment={segment}
      onSegment={showSegment}
      onFinish={isHost ? () => setEndOpen(true) : () => setLeaveOpen(true)}
      busy={busy}
      onHelp={() => setEmergencyOpen(true)}
      connection={realtimeStatus}
      remainingText={remainingText}
      overdue={timeStatus === 'overdue'}
    >
      {quickSession ? (
        <LinkedControls
          controls={quickSession}
          member={currentMember}
          nightId={snapshot.night.id}
          title={snapshot.night.title}
          active={snapshot.night.status === 'active' && currentMember.leftAt === null}
          host={isHost}
          busy={busy}
          online={online}
          pending={optimisticLogs}
          onLog={() => quickLog(currentMember)}
          onWater={() => void logWater(currentMember)}
          onUndo={() => void undo(currentMember)}
          onChoose={() => setDrinkChooser(currentMember)}
          onEditPlan={() => editPlan(currentMember)}
          onBottles={() => {
            setBottlePlanReturn(null);
            setBottlesOpen(true);
          }}
          onEnd={() => void end()}
        />
      ) : (
        <NotificationInbox key={snapshot.currentUserId} nightId={snapshot.night.id} />
      )}
      {quickSession && optimisticLogs.length > 0 ? (
        <PendingQueuePanel
          records={optimisticLogs}
          busy={busy}
          onRetry={(record) => void retryPending(record)}
          onReview={reviewPending}
          onRemove={(record) => void removePending(record)}
        />
      ) : null}
      {!quickSession &&
      segment === 'tonight' &&
      selectedMemberId &&
      selectedMemberId !== effectiveSelectedMemberId ? (
        <div className="card stack">
          <p role="status">You can no longer log for this person.</p>
          <Button type="button" onClick={() => setSelectedMemberId(snapshot.currentMemberId)}>
            Return to my log
          </Button>
        </div>
      ) : !quickSession && segment === 'tonight' ? (
        <>
          {loggableMembers.length > 1 ? (
            <ParticipantSwitcher
              members={loggableMembers}
              selfId={snapshot.currentMemberId}
              selectedId={selectedMember.id}
              onSelect={setSelectedMemberId}
              onAdd={isHost ? () => setGuestOpen(true) : undefined}
            />
          ) : null}
          {online &&
            timeStatus === 'active' &&
            currentMember.leftAt === null &&
            selectedMember.id === currentMember.id && (
              <MemoryPrompt
                key={`${snapshot.currentUserId}:${snapshot.night.id}`}
                owner={snapshot.currentUserId}
                nightId={snapshot.night.id}
              />
            )}
          <TonightView
            onRefresh={refresh}
            bottle={mainBottle}
            member={selectedMember}
            managed={selectedMember.managedByUserId === snapshot.currentUserId}
            alerts={visibleAlerts(selectedMember)}
            onDismissAlert={dismissAlert}
            night={snapshot.night}
            now={now}
            delegated={delegated}
            people={snapshot.members}
            canUndo={Boolean(
              latestActivity(selectedMember, delegated ? snapshot.currentUserId : undefined) ||
              optimisticLogs.some((record) => record.nightMemberId === selectedMember.id),
            )}
            {...(!delegated ? { onEditPlan: () => editPlan(selectedMember) } : {})}
            busy={busy || !selectedMemberId}
            onQuick={() => quickLog(selectedMember)}
            onChoose={() => setDrinkChooser(selectedMember)}
            onWater={() => void logWater(selectedMember)}
            onUndo={() => void undo(selectedMember)}
            pendingLogs={optimisticLogs.filter(
              (record) => record.nightMemberId === selectedMember.id,
            )}
          />
          {isHost && loggableMembers.length < 2 ? (
            <Button type="button" variant="secondary" onClick={() => setGuestOpen(true)}>
              <UserPlus aria-hidden="true" size={18} /> Add person
            </Button>
          ) : null}
          {!delegated && (
            <BottleLauncher
              count={bottleCount}
              onClick={() => {
                setMessage(null);
                setBottlePlanReturn(null);
                setBottlesOpen(true);
              }}
            />
          )}
          {selectedMember.id === snapshot.currentMemberId && (
            <QuickNightReturnLink
              accountId={snapshot.currentUserId}
              nightId={snapshot.night.id}
              memberId={snapshot.currentMemberId}
            />
          )}
        </>
      ) : null}

      {!quickSession && segment === 'group' ? (
        <section className="stack">
          <header className="row-between">
            <h2>Group</h2>
            <span className="muted">
              {snapshot.members.filter((person) => !person.leftAt).length} here
            </span>
          </header>
          {isHost && (
            <div className="group-invites">
              <Button type="button" full onClick={() => setInviteOpen(true)}>
                <Share2 size={18} aria-hidden="true" /> Invite someone
              </Button>
              <Button type="button" full variant="secondary" onClick={() => setGuestOpen(true)}>
                <UserPlus size={18} aria-hidden="true" /> Add person
              </Button>
            </div>
          )}
          {!isHost && <p className="muted small">The host can log for everyone.</p>}
          <div className="group-roster">
            {groupRoster(snapshot).map((member) => {
              const managed =
                member.memberType === 'guest' && member.managedByUserId === snapshot.currentUserId;
              return (
                <ParticipantCard
                  onRefresh={refresh}
                  key={member.id}
                  member={member}
                  isSelf={member.userId === snapshot.currentUserId}
                  onSelectLogger={
                    member.id !== currentMember.id && loggableMembers.includes(member)
                      ? () => {
                          setSelectedMemberId(member.id);
                          showSegment('tonight');
                        }
                      : undefined
                  }
                  onPermission={
                    canGrantLogging(snapshot, member)
                      ? () => {
                          setPermissionError('');
                          setPermission(member);
                        }
                      : undefined
                  }
                  alerts={visibleAlerts(member)}
                  onDismissAlert={dismissAlert}
                  managed={managed}
                  busy={busy}
                  onQuick={() => quickLog(member)}
                  onChoose={() => setDrinkChooser(member)}
                  onWater={() => void logWater(member)}
                  onUndo={() => void undo(member)}
                  onEditPlan={() => editPlan(member)}
                  onRemove={() => setGuestToRemove(member)}
                  pendingLogs={optimisticLogs.filter(
                    (record) => record.nightMemberId === member.id,
                  )}
                  canCheckIn={
                    member.userId !== snapshot.currentUserId &&
                    member.managedByUserId !== snapshot.currentUserId &&
                    member.leftAt === null
                  }
                  checkInLabel={member.memberType === 'guest' ? 'Ask host to check in' : 'Check in'}
                  checkInState={checkInStates[member.id] ?? 'idle'}
                  onCheckIn={() => void checkIn(member)}
                />
              );
            })}
          </div>
          <BottleLauncher
            count={bottleCount}
            onClick={() => {
              setBottlePlanReturn(null);
              setBottlesOpen(true);
            }}
          />
        </section>
      ) : null}

      {!quickSession && segment === 'more' ? (
        <section className="stack">
          <h2>Night controls</h2>
          <Card className="action-list">
            <button type="button" onClick={() => editPlan(currentMember)}>
              <Pencil aria-hidden="true" /> Adjust my plan
            </button>
            {isHost ? (
              <button type="button" onClick={() => setInviteOpen(true)}>
                <Share2 aria-hidden="true" /> Invite someone
              </button>
            ) : null}
            {isHost ? (
              <button type="button" onClick={() => setGuestOpen(true)}>
                <UserPlus aria-hidden="true" /> Add person
              </button>
            ) : null}
            {!delegated && (
              <button type="button" onClick={() => setCatchUpOpen(true)}>
                <ListPlus aria-hidden="true" />{' '}
                {selectedMember.id === currentMember.id
                  ? 'Catch up'
                  : `Catch up for ${selectedMember.displayName}`}
              </button>
            )}
            {isHost ? (
              <button type="button" disabled={busy} onClick={() => void extend()}>
                <Clock3 aria-hidden="true" /> Extend by 30 minutes
              </button>
            ) : null}
            <Link href="/account#notifications">
              <Bell aria-hidden="true" /> Reminder settings
            </Link>
          </Card>
          {initialNotificationPreferences ? (
            <ActiveReminderControls initial={initialNotificationPreferences} />
          ) : null}
          <PendingQueuePanel
            records={optimisticLogs}
            busy={busy}
            onRetry={(record) => void retryPending(record)}
            onReview={reviewPending}
            onRemove={(record) => void removePending(record)}
          />
          {isHost ? (
            <Button
              type="button"
              variant="danger"
              full
              disabled={busy}
              onClick={() => setEndOpen(true)}
            >
              End night and view summary
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              full
              disabled={busy}
              onClick={() => setLeaveOpen(true)}
            >
              <LogOut aria-hidden="true" size={20} /> Leave night
            </Button>
          )}
        </section>
      ) : null}

      {notice === null ? null : (
        <TimedNotice
          key={notice.id}
          className="toast"
          onDismiss={() => {
            setNotice(null);
            setUndoTarget(null);
          }}
        >
          <span>{notice.text}</span>
          {undoTarget === null ? null : (
            <button
              type="button"
              onClick={() => {
                const member = snapshot.members.find((item) => item.id === undoTarget.memberId);
                if (member !== undefined) void undo(member, undoTarget);
              }}
            >
              Undo
            </button>
          )}
        </TimedNotice>
      )}

      <DrinkChooser
        member={loggableMembers.find((member) => member.id === drinkChooser?.id) ?? null}
        busy={busy}
        onClose={() => setDrinkChooser(null)}
        onPlanned={(member, id) => logPlanned(member, id)}
        {...(drinkChooser && canEdit(drinkChooser)
          ? {
              onEditPlan: (member: MemberSnapshot) => {
                setDrinkChooser(null);
                editPlan(member);
              },
            }
          : {})}
      />
      <ConfirmationDialog
        draft={confirmation}
        busy={busy}
        onClose={() => {
          if (!busy) setConfirmation(null);
        }}
        onConfirm={(draft) => void submitDrink(draft, true)}
      />
      <PlanDialog
        onBottles={() => {
          if (
            planMember &&
            JSON.stringify(planDraft) !== JSON.stringify(draftItemsFromPlan(planMember.planItems))
          ) {
            setPlanError('Save your plan changes first, then choose a bottle.');
            return;
          }
          setMessage(null);
          setBottlePlanReturn(planMember);
          setPlanMember(null);
          setBottlesOpen(true);
        }}
        member={planMember}
        issue={planError}
        items={planDraft}
        setItems={(next) => {
          setPlanError(null);
          setPlanDraft(next);
        }}
        mode={planMode}
        setMode={(next) => {
          setPlanError(null);
          setPlanMode(next);
        }}
        busy={busy}
        onClose={() => {
          if (!busy) setPlanMember(null);
        }}
        onSave={() => void savePlan()}
      />
      {bottlesOpen && (
        <BottleShelf
          snapshot={snapshot}
          member={bottleMember}
          online={online}
          busy={busy}
          onChange={setSnapshot}
          onClose={() => {
            setBottlesOpen(false);
            if (bottlePlanReturn) setPlanMember(bottlePlanReturn);
          }}
          onTracking={(next) => {
            lastBottleTrackingView.current = null;
            setSnapshot(next);
            setSelectedMemberId(bottleMember.id);
            setSegment('tonight');
            setPlanMember(null);
            setBottlesOpen(false);
            setBottlePlanReturn(null);
            setMessage(null);
          }}
          onFullPlan={() => {
            setBottlesOpen(false);
            setBottlePlanReturn(null);
            editPlan(bottleMember);
          }}
          onUndo={(bottleId) => {
            const log = bottleMember.drinkLogs
              .filter((entry) => entry.sharedBottleId === bottleId && !entry.deletedAt)
              .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
            if (log)
              void undo(bottleMember, {
                id: log.id,
                kind: 'alcohol',
                memberId: bottleMember.id,
                memberName: bottleMember.displayName,
              });
          }}
          onLog={(customDrink) => {
            void submitDrink({
              member: bottleMember,
              customDrink,
              consumedAt: new Date(
                Math.max(
                  new Date().getTime(),
                  ...bottleMember.planItems.map((item) => Date.parse(item.createdAt) + 1),
                ),
              ).toISOString(),
              idempotencyKey: crypto.randomUUID(),
            });
          }}
        />
      )}
      {!delegated && invitations.next && !anotherDialogOpen && !overdueOpen && !busy && online && (
        <BottleJoinPrompt
          key={`${selectedMember.id}:${invitations.next.id}`}
          bottle={invitations.next}
          member={selectedMember}
          online={online}
          onTracking={(next, bottleId) => {
            lastBottleTrackingView.current = null;
            invitations.dismiss(bottleId);
            setSnapshot(next);
            setSegment('tonight');
            setMessage(null);
          }}
          onSkip={() => {
            if (invitations.next) invitations.dismiss(invitations.next.id);
            if (selectedMember.planSetupCompletedAt === null) editPlan(selectedMember);
          }}
          onFullPlan={() => {
            if (invitations.next) invitations.dismiss(invitations.next.id);
            editPlan(selectedMember);
          }}
        />
      )}
      <GuestDialog
        open={guestOpen}
        name={guestName}
        setName={setGuestName}
        plan={guestPlan}
        setPlan={setGuestPlan}
        mode={guestPlanMode}
        setMode={setGuestPlanMode}
        busy={busy}
        onClose={() => {
          if (!busy) setGuestOpen(false);
        }}
        onSave={() => void addGuest()}
        onInvite={() => {
          setGuestOpen(false);
          setInviteOpen(true);
        }}
      />
      <CatchUpDialog
        key={selectedMember.id}
        open={catchUpOpen}
        memberName={selectedMember.displayName}
        drinkLabel={
          (selectedMember.planItems.find((item) => item.isQuickLog) ?? selectedMember.planItems[0])
            ?.label
        }
        busy={busy}
        onClose={() => {
          if (!busy) setCatchUpOpen(false);
        }}
        onSave={(drinks, chasers, minutesAgo) =>
          void catchUp(drinks, chasers, minutesAgo, new Date())
        }
      />
      {permission && (
        <Dialog
          open
          title={
            permission.canLogForMe
              ? `Stop ${permission.displayName} logging for you?`
              : `Let ${permission.displayName} log for you?`
          }
          description={
            permission.canLogForMe
              ? 'Their earlier entries stay in your log.'
              : 'They can add drinks from your plan and chasers for this night. You can revoke access in Group.'
          }
          onClose={() => {
            if (!busy) setPermission(null);
          }}
        >
          {permissionError && (
            <p role="alert" className="error-box">
              {permissionError}
            </p>
          )}
          <Button
            type="button"
            full
            variant={permission.canLogForMe ? 'danger' : 'primary'}
            disabled={busy}
            onClick={() => void changePermission(permission)}
          >
            {permission.canLogForMe ? 'Revoke access' : 'Allow for this night'}
          </Button>
          <Button
            type="button"
            full
            variant="ghost"
            disabled={busy}
            onClick={() => setPermission(null)}
          >
            Cancel
          </Button>
        </Dialog>
      )}
      <GuestRemovalDialog
        guest={guestToRemove}
        busy={busy}
        onClose={() => {
          if (!busy) setGuestToRemove(null);
        }}
        onRemove={() => void removeGuest()}
      />
      <ShareInviteDialog
        currentUserId={snapshot.currentUserId}
        nightId={snapshot.night.id}
        nightTitle={snapshot.night.title}
        open={inviteOpen}
        initialUrl={inviteUrl}
        onClose={() => setInviteOpen(false)}
      />
      <NightContentControls snapshot={snapshot} />
      <EmergencyPanel open={emergencyOpen} onClose={() => setEmergencyOpen(false)} />
      <OverdueDialog
        open={overdueOpen}
        isHost={isHost}
        busy={busy}
        onContinue={() => setOverdueDismissedFor(snapshot.night.endsAt)}
        onExtend={() => void extend()}
        onEnd={() => setEndOpen(true)}
        onLeave={() => setLeaveOpen(true)}
      />
      <Dialog
        open={endOpen}
        title="End this night?"
        description="This ends the night for everyone and can’t be undone. Your group’s summary will be saved."
        onClose={() => {
          if (!busy) setEndOpen(false);
        }}
      >
        {optimisticLogs.length > 0 ? (
          <div className="warning-box">
            You have entries waiting to save. Keep this device online to save them.
          </div>
        ) : null}
        <div className="row">
          <Button
            type="button"
            variant="secondary"
            full
            disabled={busy}
            onClick={() => setEndOpen(false)}
          >
            Keep tracking
          </Button>
          <Button type="button" variant="danger" full disabled={busy} onClick={() => void end()}>
            {busy ? 'Ending…' : 'End night'}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={leaveOpen}
        title="Leave this night?"
        description="Your saved entries stay in the group’s record. Logging permissions expire. Use an active invitation to rejoin."
        onClose={() => {
          if (!busy) setLeaveOpen(false);
        }}
      >
        {optimisticLogs.length > 0 && (
          <p className="warning-box">
            Unsaved entries may be lost if you leave. Review them in Manage first.
          </p>
        )}
        <div className="row">
          <Button
            type="button"
            variant="secondary"
            full
            disabled={busy}
            onClick={() => setLeaveOpen(false)}
          >
            Stay
          </Button>
          <Button type="button" variant="danger" full disabled={busy} onClick={() => void leave()}>
            {busy ? 'Leaving…' : 'Leave night'}
          </Button>
        </div>
      </Dialog>
    </NightFrame>
  );
}

function PendingQueuePanel({
  records,
  busy,
  onRetry,
  onReview,
  onRemove,
}: {
  records: readonly PendingDrinkLog[];
  busy: boolean;
  onRetry: (record: PendingDrinkLog) => void;
  onReview: (record: PendingDrinkLog) => void;
  onRemove: (record: PendingDrinkLog) => void;
}) {
  if (records.length === 0) return null;
  return (
    <Card className="stack">
      <div>
        <Eyebrow>On this device</Eyebrow>
        <h3>Pending entries</h3>
      </div>
      {records.map((record) => (
        <div className="pending-entry stack" key={record.idempotencyKey}>
          <div className="row-between">
            <span>
              {record.memberDisplayName} ·{' '}
              {record.kind === 'water'
                ? 'Chaser'
                : (record.planItemLabel ?? record.drinkSnapshot?.label ?? 'Drink')}
            </span>
            <span
              className={`pill${record.status === 'permanent_failure' || record.status === 'needs_confirmation' ? ' pill-warning' : ''}`}
            >
              {pendingStatusLabel(record.status)}
            </span>
          </div>
          {record.lastError === undefined ? null : (
            <p className="muted small">{record.lastError}</p>
          )}
          <div className="row">
            {record.status === 'needs_confirmation' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => onReview(record)}
              >
                Review
              </Button>
            ) : null}
            {record.status === 'failed' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => onRetry(record)}
              >
                Retry
              </Button>
            ) : null}
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onRemove(record)}>
              Remove
            </Button>
          </div>
        </div>
      ))}
    </Card>
  );
}

function ConfirmationDialog({
  draft,
  busy,
  onClose,
  onConfirm,
}: {
  draft: DrinkDraft | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (draft: DrinkDraft) => void;
}) {
  const warnings = draft?.warnings ?? [];
  return (
    <Dialog
      open={draft !== null}
      title="Confirm this log"
      description={draft === null ? undefined : `Logging for ${draft.member.displayName}.`}
      onClose={onClose}
    >
      {warnings.includes('plan_exceeded') ? (
        <div className="warning-box">This is beyond the plan for {draft?.member.displayName}.</div>
      ) : null}
      {warnings.includes('after_end') ? (
        <div className="warning-box">Your planned night has ended.</div>
      ) : null}
      <div className="row">
        <Button type="button" variant="secondary" full onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          full
          disabled={busy || draft === null}
          onClick={() => {
            if (draft !== null) onConfirm(draft);
          }}
        >
          Log anyway
        </Button>
      </div>
    </Dialog>
  );
}

function PlanDialog({
  issue,
  onBottles,
  member,
  items,
  setItems,
  mode,
  setMode,
  busy,
  onClose,
  onSave,
}: {
  issue: string | null;
  onBottles: () => void;
  member: MemberSnapshot | null;
  items: PlanDraftItem[];
  setItems: (items: PlanDraftItem[]) => void;
  mode: PlanSetupMode;
  setMode: (mode: PlanSetupMode) => void;
  busy: boolean;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <Dialog
      open={member !== null}
      title={member === null ? 'Your plan' : `${member.displayName}'s plan`}
      description="Changes apply to future entries."
      onClose={onClose}
    >
      <PlanEditor items={items} mode={mode} onModeChange={setMode} onChange={setItems} />
      <Button type="button" variant="secondary" full disabled={busy} onClick={onBottles}>
        Choose a shared bottle
      </Button>
      <div className="plan-save">
        {issue && (
          <p role="alert" className="warning-box">
            {issue}
          </p>
        )}
        <Button
          type="button"
          full
          disabled={busy || mode === 'unselected' || (mode === 'drinks' && !items.length)}
          onClick={onSave}
        >
          {busy ? 'Saving…' : 'Save plan'}
        </Button>
      </div>
    </Dialog>
  );
}

function GuestDialog({
  open,
  name,
  setName,
  plan,
  setPlan,
  mode,
  setMode,
  busy,
  onClose,
  onSave,
  onInvite,
}: {
  open: boolean;
  name: string;
  setName: (name: string) => void;
  plan: PlanDraftItem[];
  setPlan: (plan: PlanDraftItem[]) => void;
  mode: PlanSetupMode;
  setMode: (mode: PlanSetupMode) => void;
  busy: boolean;
  onClose: () => void;
  onSave: () => void;
  onInvite: () => void;
}) {
  return (
    <Dialog
      open={open}
      title="Add person"
      description="You’ll log their drinks for them."
      onClose={onClose}
    >
      <div className="field">
        <label htmlFor="new-guest-name">Display name</label>
        <input
          id="new-guest-name"
          className="input"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <PlanEditor compact items={plan} mode={mode} onModeChange={setMode} onChange={setPlan} />
      <Button type="button" full disabled={busy} onClick={onSave}>
        {busy ? 'Adding…' : 'Add person'}
      </Button>
      <Button type="button" variant="ghost" full disabled={busy} onClick={onInvite}>
        Invite an account user instead
      </Button>
    </Dialog>
  );
}

function CatchUpDialog({
  open,
  memberName,
  drinkLabel,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  memberName: string;
  drinkLabel: string | undefined;
  busy: boolean;
  onClose: () => void;
  onSave: (drinks: number, chasers: number, minutesAgo: number) => void;
}) {
  const [drinks, setDrinks] = useState(0);
  const [chasers, setChasers] = useState(0);
  const [minutesAgo, setMinutesAgo] = useState(15);

  const adjust = (value: number, delta: number) => Math.max(0, Math.min(10, value + delta));
  const submit = () => {
    if (drinks + chasers === 0) return;
    onSave(drinks, chasers, minutesAgo);
    setDrinks(0);
    setChasers(0);
    setMinutesAgo(15);
  };

  return (
    <Dialog
      open={open}
      title="Anything you forgot to add?"
      description={`Add missed entries for ${memberName}. Times are approximate.`}
      onClose={onClose}
    >
      <div className="catch-up-counts">
        <Counter
          label="Drinks"
          value={drinks}
          onChange={(delta) => setDrinks(adjust(drinks, delta))}
        />
        <Counter
          label="Chasers"
          value={chasers}
          onChange={(delta) => setChasers(adjust(chasers, delta))}
        />
      </div>
      {drinkLabel ? <p className="muted small">Drinks will be logged as {drinkLabel}.</p> : null}
      <div className="field">
        <label htmlFor="catch-up-time">About when?</label>
        <select
          id="catch-up-time"
          className="input"
          value={minutesAgo}
          onChange={(event) => setMinutesAgo(Number(event.target.value))}
        >
          <option value={0}>Just now</option>
          <option value={15}>About 15 minutes ago</option>
          <option value={30}>About 30 minutes ago</option>
          <option value={60}>About an hour ago</option>
        </select>
        <p className="muted small">
          dwd keeps both the approximate activity time and when you added it.
        </p>
      </div>
      <Button type="button" full disabled={busy || drinks + chasers === 0} onClick={submit}>
        {busy ? 'Adding…' : 'Add missed entries'}
      </Button>
    </Dialog>
  );
}

function Counter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (delta: number) => void;
}) {
  return (
    <div className="catch-up-counter">
      <strong>{label}</strong>
      <div className="row">
        <Button
          type="button"
          variant="secondary"
          aria-label={`Remove one ${label}`}
          onClick={() => onChange(-1)}
        >
          −
        </Button>
        <span className="big-count" aria-live="polite">
          {value}
        </span>
        <Button
          type="button"
          variant="secondary"
          aria-label={`Add one ${label}`}
          onClick={() => onChange(1)}
        >
          +
        </Button>
      </div>
    </div>
  );
}

function GuestRemovalDialog({
  guest,
  busy,
  onClose,
  onRemove,
}: {
  guest: MemberSnapshot | null;
  busy: boolean;
  onClose: () => void;
  onRemove: () => void;
}) {
  return (
    <Dialog
      open={guest !== null}
      title={guest === null ? 'Remove guest' : `Remove ${guest.displayName}?`}
      description="You will no longer be able to add drinks for them. Their past entries stay in the summary."
      onClose={onClose}
    >
      <div className="row">
        <Button type="button" variant="secondary" full onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="danger" full disabled={busy} onClick={onRemove}>
          {busy ? 'Removing…' : 'Remove guest'}
        </Button>
      </div>
    </Dialog>
  );
}

function OverdueDialog({
  open,
  isHost,
  busy,
  onContinue,
  onExtend,
  onEnd,
  onLeave,
}: {
  open: boolean;
  isHost: boolean;
  busy: boolean;
  onContinue: () => void;
  onExtend: () => void;
  onEnd: () => void;
  onLeave: () => void;
}) {
  return (
    <Dialog
      open={open}
      title="Your planned night has ended."
      description="The shared night remains active until the host ends it. Alcohol logs now require confirmation."
      onClose={onContinue}
    >
      {isHost ? (
        <Button type="button" variant="danger" full disabled={busy} onClick={onEnd}>
          End night and view summary
        </Button>
      ) : null}
      {isHost ? (
        <Button type="button" variant="secondary" full disabled={busy} onClick={onExtend}>
          Extend by 30 minutes
        </Button>
      ) : null}
      <Button type="button" full onClick={onContinue}>
        Continue tracking without extending
      </Button>
      {isHost ? null : (
        <Button type="button" variant="secondary" full disabled={busy} onClick={onLeave}>
          Leave night
        </Button>
      )}
    </Dialog>
  );
}

function latestActivity(member: MemberSnapshot, actor?: string): UndoTarget | null {
  const entries: Array<{ id: string; kind: ActivityKind; createdAt: string }> = [
    ...member.drinkLogs
      .filter((log) => !log.deletedAt && (!actor || log.actorUserId === actor))
      .map((log) => ({
        id: log.id,
        kind: 'alcohol' as const,
        createdAt: log.createdAt,
      })),
    ...member.waterLogs
      .filter((log) => !log.deletedAt && (!actor || log.actorUserId === actor))
      .map((log) => ({
        id: log.id,
        kind: 'water' as const,
        createdAt: log.createdAt,
      })),
  ];
  const latest = entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  return latest === undefined
    ? null
    : { id: latest.id, kind: latest.kind, memberId: member.id, memberName: member.displayName };
}

function formatRemaining(endsAt: string, now: Date): string {
  const minutes = Math.max(0, Math.ceil((Date.parse(endsAt) - now.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min remaining`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ''} left`;
}

function pendingStatusLabel(status: PendingDrinkLog['status']): string {
  if (status === 'needs_confirmation') return 'Review needed';
  if (status === 'permanent_failure') return 'Could not save';
  if (status === 'failed') return 'Retry available';
  if (status === 'syncing') return 'Saving';
  return 'Waiting';
}
