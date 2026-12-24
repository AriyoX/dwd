import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { invalidateAccountQuery } from '@/lib/account-query-state';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  calculatePlanTotal,
  determinePlanStatus,
  canUserDeleteLog,
  canUserLogForMember,
  canUserEndOrExtendNight,
  canUserLeaveNight,
  bottlePlanProgress,
  calculateEthanolGrams,
  hasUnknownAmounts,
  quickCounts,
  quickMainDrink,
} from '@dwd/core';
import { endNight, extendNight, leaveNight, softDeleteActivity, visibleAlerts } from '@dwd/data';
import { Choice } from '@/components/choice';
import { NavigationRow } from '@/components/navigation-row';
import { NightPeople } from '@/components/night-people';
import { NightCheckIns } from '@/components/night-check-ins';
import { NightActivity } from '@/components/night-activity';
import { Action, PrimaryButton } from '@/components/primary-button';
import { SessionTally } from '@/components/session-tally';
import { QuickLogControls } from '@/components/quick-log-controls';
import { MemoryPrompt } from '@/components/memory-prompt';
import { QuickLogReturn } from '@/components/quick-log-return';
import { LoadingPanel, Notice, Panel, RetryPanel, Screen } from '@/components/screen';
import { useNight } from '@/hooks/use-night';
import { useNightDestination, retireDestination } from '@/hooks/use-direct-logging';
import { useLogging } from '@/hooks/use-logging';
import { confirmAction } from '@/lib/confirm';
import { plannedEndKey } from '@/lib/catch-up';
import { useSupabase } from '@/providers/supabase-provider';
import { useTheme } from '@/providers/theme-provider';
import { availableBottles, nightAccess } from '@/lib/night-features';
import { useOffline } from '@/providers/offline-provider';
import { useConnectivity } from '@/providers/connectivity-provider';
import { pendingForSnapshot } from '@/lib/offline-logging';
import { ensureNightInvite } from '@/lib/automatic-invite';
import { actorClient } from '@/lib/actor-client';
import { QuickNightActivity } from '@/components/quick-night-activity';

export default function NightScreen() {
  const { nightId, memberId, activityAction } = useLocalSearchParams<{
    nightId: string;
    memberId?: string;
    activityAction?: string;
  }>();
  const router = useRouter();
  const { client, session, status } = useSupabase();
  const { colors, typography } = useTheme();
  const { records, outbox } = useOffline();
  const { online } = useConnectivity();
  const { snapshot, issue, refresh, now, refreshing, cached, readAt } = useNight(nightId);
  useNightDestination({ snapshot, records, now, nightId, readAt });
  const logging = useLogging((remote) => {
    if (remote) void refresh();
  }, snapshot);
  const [selection, setSelection] = useState<{
    destination: string | undefined;
    memberId: string;
  } | null>(null);
  const [section, setSection] = useState<'Tonight' | 'Group' | 'Manage'>(
    activityAction ? 'Manage' : 'Tonight',
  );
  const scroll = useRef<ScrollView>(null);
  function showSection(next: typeof section) {
    setSection(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const dismissedEnd = useRef<string | null>(null);
  const endAt = snapshot?.night.endsAt;
  const owner = snapshot?.currentUserId;
  const nightStatus = snapshot?.night.status;
  useFocusEffect(
    useCallback(() => {
      if (!endAt || !owner || nightStatus !== 'active' || Date.parse(endAt) > now) return;
      const key = plannedEndKey(owner, nightId);
      let dismissed = dismissedEnd.current === `${owner}:${endAt}`;
      try {
        dismissed ||= globalThis.localStorage.getItem(key) === endAt;
      } catch {
        /* Retain an in-memory dismissal. */
      }
      if (!dismissed) {
        dismissedEnd.current = `${owner}:${endAt}`;
        try {
          globalThis.localStorage.setItem(key, endAt);
        } catch {
          /* The in-memory dismissal still prevents a loop. */
        }
        router.push(`/night/${nightId}/planned-end`);
      }
    }, [endAt, owner, nightStatus, nightId, now, router]),
  );
  const actor = snapshot?.members.find((m) => m.id === snapshot.currentMemberId) ?? null;
  const manageable =
    snapshot?.members.filter((target) =>
      canUserLogForMember({
        actorUserId: snapshot.currentUserId,
        actorMembership: actor,
        targetMember: target,
        night: snapshot.night,
      }),
    ) ?? [];
  const selected = selection?.destination === memberId ? selection?.memberId : memberId;
  const member = manageable.find((m) => m.id === selected) ?? actor;
  const allowed =
    member &&
    snapshot &&
    canUserLogForMember({
      actorUserId: snapshot.currentUserId,
      actorMembership: actor,
      targetMember: member,
      night: snapshot.night,
    });
  const delegated = Boolean(snapshot && member && !nightAccess(snapshot, member.id).canEdit);
  const waiting = records.some((r) => r.nightId === nightId && r.actorUserId === owner);
  const drinks = member?.drinkLogs.filter((log) => !log.deletedAt) ?? [];
  const water = member?.waterLogs.filter((log) => !log.deletedAt) ?? [];
  const pending = snapshot
    ? pendingForSnapshot(snapshot, records).filter(
        (record) =>
          record.nightMemberId === member?.id &&
          record.status !== 'permanent_failure' &&
          record.status !== 'needs_confirmation',
      )
    : [];
  const earlier = quickCounts(member?.quickLogs ?? []);
  const quick = member ? quickMainDrink(member) : undefined;
  const mainBottle = snapshot?.sharedBottles?.find((b) => b.id === quick?.sharedBottleId);
  const planned = calculatePlanTotal(member?.planItems.filter((p) => !p.archivedAt) ?? []);
  const planStatus = determinePlanStatus(
    drinks.reduce((sum, log) => sum + log.ethanolGrams, 0) +
      pending.reduce(
        (sum, record) =>
          sum +
          (record.drinkSnapshot
            ? calculateEthanolGrams(record.drinkSnapshot.volumeMl, record.drinkSnapshot.abvPercent)
            : 0),
        0,
      ),
    planned,
  );
  const latest = [
    ...drinks.map((entry) => ({ ...entry, kind: 'alcohol' as const })),
    ...water.map((entry) => ({ ...entry, kind: 'water' as const })),
  ]
    .filter(
      (entry) =>
        snapshot &&
        member &&
        canUserDeleteLog(
          {
            actorUserId: snapshot.currentUserId,
            actorMembership: actor,
            targetMember: member,
            night: snapshot.night,
          },
          entry.actorUserId,
        ),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  async function undo() {
    if (!member || !allowed || busy || logging.busy) return;
    const local = [...pending].sort(
      (a, b) => Date.parse(b.createdLocallyAt) - Date.parse(a.createdLocallyAt),
    )[0];
    if (local && (!latest || Date.parse(local.createdLocallyAt) >= Date.parse(latest.createdAt))) {
      if (outbox) await mutate(() => outbox.remove(local.idempotencyKey), 'Entry removed.');
    } else if (latest && client) {
      await mutate(() => softDeleteActivity(client, latest.id, latest.kind), 'Entry removed.');
    }
  }
  const host = snapshot && canUserEndOrExtendNight(snapshot.currentUserId, snapshot.night);
  const canLeave = Boolean(
    snapshot && actor && canUserLeaveNight(snapshot.currentUserId, snapshot.night, actor),
  );
  useEffect(() => {
    // Resume an unfinished invitation after a restart or reconnection. An
    // explicit revocation remains off, and an existing token is reused.
    if (
      !host ||
      nightStatus !== 'active' ||
      online === false ||
      !client ||
      !session ||
      owner !== session.user.id
    )
      return;
    void ensureNightInvite(
      globalThis.localStorage,
      actorClient(client, session.access_token),
      session.user.id,
      nightId,
    ).catch(() => undefined);
  }, [host, nightStatus, online, client, session, owner, nightId]);
  async function mutate(action: () => Promise<unknown>, success: string) {
    if (inFlight.current || logging.busy) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage(success);
      await refresh();
    } catch {
      setMessage('Could not save the change. Refresh and try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function finish() {
    if (
      !client ||
      !snapshot ||
      !session ||
      session.user.id !== snapshot.currentUserId ||
      !host ||
      !(await confirmAction(
        'End this night?',
        'This ends the night for everyone and saves the recap.' +
          (waiting ? ' Some entries still need saving. Keep this device online.' : ''),
        'End night',
        true,
      ))
    )
      return;
    const current = activityHandlers.current;
    if (current?.owner !== session.user.id || current.nightId !== nightId || !current.host) return;
    await mutate(async () => {
      await endNight(actorClient(client, session.access_token), nightId);
      retireDestination(nightId);
      invalidateAccountQuery(snapshot.currentUserId, 'finished-nights');
      router.replace(`/night/${nightId}/summary`);
    }, 'Night ended.');
  }
  async function leave() {
    if (
      !client ||
      !snapshot ||
      !session ||
      session.user.id !== snapshot.currentUserId ||
      !canLeave ||
      !(await confirmAction(
        'Leave this night?',
        'Your saved entries stay in the group and your logging access ends. Everyone else can keep logging. Rejoin with an active invite.' +
          (waiting ? ' Unsaved entries may be lost if you leave.' : ''),
        'Leave night',
      ))
    )
      return;
    const current = activityHandlers.current;
    if (current?.owner !== session.user.id || current.nightId !== nightId || !current.canLeave)
      return;
    await mutate(async () => {
      await leaveNight(actorClient(client, session.access_token), nightId);
      retireDestination(nightId);
      router.replace('/');
    }, '');
  }
  const activityHandlers = useRef<{
    finish: () => Promise<void>;
    leave: () => Promise<void>;
    owner: string | undefined;
    nightId: string;
    host: boolean;
    canLeave: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    activityHandlers.current = {
      finish,
      leave,
      owner: session?.user.id,
      nightId,
      host: Boolean(host),
      canLeave,
    };
    return () => {
      activityHandlers.current = null;
    };
  });
  const handledActivity = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!activityAction) {
        handledActivity.current = null;
        return;
      }
      if (
        !snapshot ||
        cached ||
        busy ||
        logging.busy ||
        !client ||
        !session ||
        handledActivity.current === activityAction
      )
        return;
      handledActivity.current = activityAction;
      router.setParams({ activityAction: undefined });
      setSection('Manage');
      if (activityAction === 'endNight' && host) void activityHandlers.current?.finish();
      if (activityAction === 'leaveNight' && canLeave) void activityHandlers.current?.leave();
    }, [
      activityAction,
      snapshot,
      cached,
      busy,
      logging.busy,
      client,
      session,
      router,
      host,
      canLeave,
    ]),
  );
  const activity =
    snapshot && member ? (
      <NightActivity
        key={`${nightId}:${member.id}`}
        snapshot={snapshot}
        nightId={nightId}
        member={member}
        timezone={snapshot.night.timezone}
        now={now}
        busy={busy || logging.busy}
        canUndo={(logActorId) =>
          snapshot.night.status === 'active' &&
          canUserDeleteLog(
            {
              actorUserId: snapshot.currentUserId,
              actorMembership: actor,
              targetMember: member,
              night: snapshot.night,
            },
            logActorId,
          )
        }
        onUndo={(id, kind) => {
          if (client) void mutate(() => softDeleteActivity(client, id, kind), 'Entry removed.');
        }}
      />
    ) : null;
  return (
    <Screen
      insetTop={false}
      scrollRef={scroll}
      contentStyle={{ gap: 16 }}
      footer={
        snapshot?.night.status === 'active' ? (
          <>
            {logging.issue || logging.notice ? (
              <Notice
                dismissible
                message={logging.issue || logging.notice || ''}
                error={Boolean(logging.issue)}
              />
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                backgroundColor: colors.surface,
                borderRadius: 20,
                padding: 5,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              {(['Tonight', 'Group', 'Manage'] as const).map((item) => (
                <Action
                  key={item}
                  label={item}
                  selected={section === item}
                  onPress={() => showSection(item)}
                  containerStyle={{ flex: 1 }}
                  style={{
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 4,
                    borderRadius: 15,
                    backgroundColor: section === item ? colors.primarySoft : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      color: section === item ? colors.primary : colors.muted,
                      fontSize: 15,
                      fontWeight: '600',
                      textAlign: 'center',
                    }}
                  >
                    {item}
                  </Text>
                </Action>
              ))}
            </View>
          </>
        ) : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh(true)}
          tintColor={colors.primary}
        />
      }
    >
      <Stack.Screen
        options={{
          title:
            snapshot?.night.status === 'ended'
              ? 'Night ended'
              : (snapshot?.night.title ?? 'Tonight'),
        }}
      />
      {status !== 'signed-in' ? (
        <Panel>
          <Notice message="Sign in to open this night." />
          <PrimaryButton label="Sign in" onPress={() => router.replace('/account')} />
        </Panel>
      ) : issue && !snapshot ? (
        <RetryPanel issue={issue} retry={() => void refresh()} />
      ) : !snapshot ? (
        <LoadingPanel />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {snapshot.night.status === 'ended' ? (
              <Text accessibilityRole="header" style={{ ...typography.sectionTitle, flexGrow: 1 }}>
                {snapshot.night.title}
              </Text>
            ) : (
              <Text style={{ ...typography.body, flexGrow: 1 }}>
                Until{' '}
                {new Date(snapshot.night.endsAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZone: snapshot.night.timezone,
                })}
              </Text>
            )}
            {snapshot.night.status === 'active' && (
              <Action
                label="Memories"
                onPress={() => router.push(`/night/${nightId}/photos`)}
                style={{ minWidth: 48, justifyContent: 'center', paddingHorizontal: 8 }}
              >
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>
                  Memories
                </Text>
              </Action>
            )}
            <Action
              label="Get help"
              onPress={() => router.push(`/night/${nightId}/help`)}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>
                Get help
              </Text>
            </Action>
          </View>
          {issue ? (
            cached ? (
              <Notice message={issue} />
            ) : (
              <RetryPanel issue={issue} retry={() => void refresh()} />
            )
          ) : online === false && snapshot.night.status === 'active' ? (
            <Notice message="You're offline. We'll save your entries for later." />
          ) : null}
          {message ? <Notice dismissible message={message} /> : null}
          {snapshot.night.status === 'active' &&
          section === 'Tonight' &&
          selected &&
          selected !== member?.id ? (
            <Panel>
              <Notice message="You can no longer log for this person." />
              <PrimaryButton
                label="Return to my log"
                onPress={() =>
                  setSelection({ destination: memberId, memberId: snapshot.currentMemberId })
                }
              />
            </Panel>
          ) : snapshot.night.status === 'active' && section === 'Tonight' && member ? (
            <>
              {manageable.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, padding: 4 }}
                >
                  {manageable.map((person) => (
                    <View key={person.id} style={{ minWidth: 120, maxWidth: 220 }}>
                      <Choice
                        compact
                        label={person.id === actor?.id ? 'You' : person.displayName}
                        selected={person.id === member.id}
                        disabled={busy || logging.busy}
                        onPress={() => setSelection({ destination: memberId, memberId: person.id })}
                      />
                    </View>
                  ))}
                </ScrollView>
              ) : null}
              {online !== false &&
              !cached &&
              actor?.leftAt === null &&
              member.id === actor.id &&
              now < Date.parse(snapshot.night.endsAt) ? (
                <MemoryPrompt
                  key={`${snapshot.currentUserId}:${nightId}`}
                  owner={snapshot.currentUserId}
                  nightId={nightId}
                />
              ) : null}
              <View style={{ gap: 20 }}>
                <SessionTally
                  scope={
                    member.id === actor?.id
                      ? member.displayName
                      : `Logging for ${member.displayName}`
                  }
                  drinks={
                    drinks.length +
                    earlier.drink +
                    pending.filter((record) => record.kind === 'alcohol').length
                  }
                  chasers={
                    water.length +
                    earlier.chaser +
                    pending.filter((record) => record.kind === 'water').length
                  }
                  highlight={planStatus === 'exceeded' || (planned > 0 && planStatus === 'reached')}
                  status={
                    hasUnknownAmounts(member.quickLogs)
                      ? undefined
                      : member.planSetupCompletedAt === null
                        ? 'Plan not set'
                        : planned === 0 && planStatus !== 'exceeded'
                          ? 'Chaser only'
                          : planStatus === 'within_plan'
                            ? 'Within plan'
                            : planStatus === 'reached'
                              ? 'Plan reached'
                              : 'Over plan'
                  }
                />
                {hasUnknownAmounts(member.quickLogs) && (
                  <Text style={typography.body}>
                    Some drinks have no size, so plan progress is unavailable.
                  </Text>
                )}
                {delegated && !quick && member.planSetupCompletedAt === null && (
                  <Text style={typography.body}>
                    {member.displayName} needs to choose a drink before you can log it for them.
                  </Text>
                )}
                {allowed ? (
                  <QuickLogControls
                    mainDrink={quick}
                    onEditPlan={
                      !delegated
                        ? () =>
                            router.push({
                              pathname: `/night/${nightId}/plan`,
                              params: { memberId: member.id },
                            })
                        : undefined
                    }
                    hideChaser={delegated && !quick}
                    {...(delegated
                      ? {
                          accessibleLabel: `${quick ? 'Log ' + quick.label : 'Log chaser'} for ${member.displayName}`,
                        }
                      : {})}
                    label={
                      delegated && !quick
                        ? 'Log chaser'
                        : mainBottle &&
                            (mainBottle.closedAt || mainBottle.remainingMl < (quick?.volumeMl ?? 0))
                          ? 'Choose a drink'
                          : quick
                            ? `Log ${quick.label}`
                            : member.planSetupCompletedAt === null
                              ? 'Set your plan'
                              : 'Choose a drink'
                    }
                    {...(quick
                      ? {
                          detail: `${quick.volumeMl} ml · ${quick.abvPercent}%${mainBottle ? ' · shared bottle' : ''}`,
                        }
                      : {})}
                    busy={logging.busy}
                    disabled={busy}
                    canUndo={Boolean(pending.length || latest)}
                    onLog={() => {
                      if (delegated && !quick) {
                        void logging.log(member.id, 'water');
                        return;
                      }
                      if (
                        mainBottle &&
                        (mainBottle.closedAt || mainBottle.remainingMl < (quick?.volumeMl ?? 0))
                      ) {
                        router.push({
                          pathname: `/night/${nightId}/${delegated ? 'log' : 'bottles'}`,
                          params: { memberId: member.id },
                        });
                      } else if (quick) {
                        void logging.log(member.id, { planItemId: quick.id });
                      } else {
                        router.push({
                          pathname: `/night/${nightId}/${member.planSetupCompletedAt === null ? 'plan' : 'log'}`,
                          params: { memberId: member.id },
                        });
                      }
                    }}
                    onChaser={() => void logging.log(member.id, 'water')}
                    onUndo={() => void undo()}
                    onChoose={
                      delegated && member.planItems.length < 2
                        ? undefined
                        : () =>
                            router.push({
                              pathname: `/night/${nightId}/${member.planSetupCompletedAt === null ? 'plan' : 'log'}`,
                              params: { memberId: member.id },
                            })
                    }
                  />
                ) : null}
                {mainBottle && quick ? (
                  <Text style={typography.body}>
                    {mainBottle.closedAt
                      ? 'Bottle put away'
                      : `${mainBottle.remainingMl} ml left in ${mainBottle.label}`}
                  </Text>
                ) : null}
                <QuickNightActivity member={member} refresh={refresh} />
              </View>
              {allowed && !delegated ? (
                <View style={{ gap: 12 }}>
                  <PrimaryButton
                    label="Shared bottles"
                    icon="wine-outline"
                    variant="secondary"
                    disabled={busy || logging.busy}
                    onPress={() =>
                      router.push({
                        pathname: `/night/${nightId}/bottles`,
                        params: { memberId: member.id },
                      })
                    }
                  />
                  {availableBottles(snapshot, member.id)
                    .filter(
                      (bottle) =>
                        !bottle.closedAt &&
                        bottle.remainingMl > 0 &&
                        !member.planItems.some(
                          (item) => !item.archivedAt && item.sharedBottleId === bottle.id,
                        ),
                    )
                    .map((bottle) => (
                      <Panel key={bottle.id} style={{ padding: 14, gap: 4 }}>
                        <Text style={typography.body}>On the table</Text>
                        <NavigationRow
                          label={`Join ${bottle.label}`}
                          icon="wine-outline"
                          detail={`${bottle.pourMl} ml per drink · ${bottle.remainingMl} ml left`}
                          disabled={busy || logging.busy}
                          onPress={() =>
                            router.push({
                              pathname: `/night/${nightId}/bottles`,
                              params: { memberId: member.id, bottleId: bottle.id },
                            })
                          }
                        />
                      </Panel>
                    ))}
                </View>
              ) : null}
            </>
          ) : null}
          {section === 'Tonight' && snapshot.night.status === 'active' && !delegated && (
            <QuickLogReturn now={now} nightId={nightId} memberId={snapshot.currentMemberId} />
          )}
          {(section === 'Tonight' || nightStatus === 'ended') && activity}
          {snapshot.night.status === 'ended' ? (
            <PrimaryButton
              label="View recap"
              onPress={() => router.replace(`/night/${nightId}/summary`)}
            />
          ) : (
            <>
              <NightCheckIns
                key={`${snapshot.currentUserId}:${nightId}`}
                snapshot={snapshot}
                now={now}
              />
              {visibleAlerts(snapshot)
                .filter((alert) => !alert.expiresAt || Date.parse(alert.expiresAt) > now)
                .map((alert) => (
                  <Notice key={alert.id} dismissible message={alert.message} />
                ))}
              {member && section === 'Manage' ? (
                <Panel style={{ gap: 4 }}>
                  {nightAccess(snapshot, delegated ? snapshot.currentMemberId : member.id)
                    .canEdit ? (
                    <NavigationRow
                      label={
                        delegated
                          ? 'Adjust my plan'
                          : member.id === actor?.id
                            ? 'Edit plan'
                            : `Edit ${member.displayName}’s plan`
                      }
                      icon="create-outline"
                      disabled={busy || logging.busy}
                      onPress={() =>
                        router.push({
                          pathname: `/night/${nightId}/plan`,
                          params: { memberId: delegated ? snapshot.currentMemberId : member.id },
                        })
                      }
                    />
                  ) : null}
                  {mainBottle && quick ? (
                    <Text style={typography.body}>
                      {bottlePlanProgress(mainBottle.id, drinks, quick.volumeMl)} drinks from{' '}
                      {mainBottle.label} · {quick.plannedQuantity} planned
                    </Text>
                  ) : null}
                  {allowed && !delegated ? (
                    <NavigationRow
                      label={
                        member.id === actor?.id
                          ? 'Add missed entries'
                          : `Add missed entries for ${member.displayName}`
                      }
                      icon="time-outline"
                      disabled={busy || logging.busy}
                      onPress={() =>
                        router.push({
                          pathname: `/night/${nightId}/catch-up`,
                          params: { memberId: member.id },
                        })
                      }
                    />
                  ) : null}
                  <NavigationRow
                    label="Reminders"
                    icon="notifications-outline"
                    onPress={() => router.push(`/night/${nightId}/reminders`)}
                  />
                  {Date.parse(snapshot.night.endsAt) <= now ? (
                    <NavigationRow
                      label="Night check-in"
                      icon="moon-outline"
                      onPress={() => router.push(`/night/${nightId}/planned-end`)}
                    />
                  ) : null}
                </Panel>
              ) : null}
            </>
          )}
          {section === 'Group' && nightStatus === 'active' && (
            <>
              <NightPeople
                key={`${snapshot.currentUserId}:${nightId}`}
                snapshot={snapshot}
                busy={busy || logging.busy}
                refresh={refresh}
                onInvite={host ? () => router.push(`/night/${nightId}/invite`) : undefined}
                onSelectLogger={(id) => {
                  setSelection({ destination: memberId, memberId: id });
                  showSection('Tonight');
                }}
              />
            </>
          )}
          {section === 'Manage' && nightStatus === 'active' && (
            <>
              {host ? (
                <Panel>
                  <PrimaryButton
                    label="Extend by 30 minutes"
                    icon="time-outline"
                    variant="secondary"
                    busy={busy}
                    disabled={logging.busy}
                    onPress={() => {
                      if (client)
                        void mutate(() => extendNight(client, nightId, 30), 'End time extended.');
                    }}
                  />
                  <PrimaryButton
                    label="End night"
                    variant="danger"
                    disabled={busy || logging.busy}
                    onPress={() => void finish()}
                  />
                </Panel>
              ) : canLeave ? (
                <PrimaryButton
                  label="Leave night"
                  variant="secondary"
                  disabled={busy || logging.busy}
                  onPress={() => void leave()}
                />
              ) : null}
              <PrimaryButton
                label="Report content or block someone"
                variant="quiet"
                onPress={() => router.push(`/night/${nightId}/report`)}
              />
            </>
          )}
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 19 }}>
            DWD cannot determine sobriety or driving safety.
          </Text>
        </>
      )}
      {!snapshot &&
      status === 'signed-in' &&
      records.some((record) => record.nightId === nightId) ? (
        <NightActivity nightId={nightId} timezone="UTC" />
      ) : null}
    </Screen>
  );
}
