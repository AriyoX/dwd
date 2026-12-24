import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import {
  QUICK_LOG_RETENTION,
  QUICK_SWITCH,
  quickSwitchDue,
  availableQuickEntries,
  isQuickSessionStale,
  quickCountLabel,
  quickShotLabel,
  quickCounts,
  quickLinkedNight,
  quickKindLabel,
  quickCorrectionKind,
  quickEntryLocked,
  quickRelativeTime,
  compareQuickEntries,
  unresolvedQuickTransfers,
  type QuickKind,
} from '@dwd/core';
import { authHandoff } from '@/lib/auth-state';
import { useQuickLog } from '@/hooks/use-quick-log';
import { useQuickDestination } from '@/hooks/use-direct-logging';
import { confirmAction } from '@/lib/confirm';
import { Action, PrimaryButton } from '@/components/primary-button';
import { Notice, Panel, Screen } from '@/components/screen';
import { Choice } from '@/components/choice';
import { useSupabase } from '@/providers/supabase-provider';
import { useOnboarding } from '@/providers/onboarding-provider';
import { useTheme } from '@/providers/theme-provider';
import { LegalLinks } from '@/components/auth-chrome';
import { useQuickSync } from '@/providers/quick-sync-provider';
import { QuickLogAds } from '@/components/quick-log-ads';
import { LinkedQuickLog } from '@/components/linked-quick-log';
import { SessionTally } from '@/components/session-tally';
import { nightPrompt } from '@dwd/contracts';
import { ActiveNightOffer } from '@/components/active-night-offer';
import { QuickLogControls } from '@/components/quick-log-controls';

export default function QuickLogScreen() {
  const params = useLocalSearchParams<{
    scope?: string;
    sessionId?: string;
    activityFinish?: string;
  }>();
  const { scope } = useQuickLog(params.scope === 'guest', params.sessionId);
  return (
    <Logger
      key={`${scope}:${params.sessionId ?? ''}`}
      guest={params.scope === 'guest'}
      selectedId={params.sessionId}
      activityFinish={params.activityFinish}
    />
  );
}
function Logger({
  guest,
  selectedId,
  activityFinish,
}: {
  guest: boolean;
  selectedId: string | undefined;
  activityFinish: string | undefined;
}) {
  const { store, state, scope } = useQuickLog(guest, selectedId);
  const { session: account } = useSupabase();
  const { complete: completeIntroduction } = useOnboarding();
  const { issue: syncIssue, retrySync } = useQuickSync();
  const { colors, typography } = useTheme();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [selected, setSelected] = useState(selectedId);

  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState(false);
  const undo = state.record.undo;
  const [issue, setIssue] = useState<string | null>(null);
  const [continued, setContinued] = useState<string | null>(null);
  useQuickDestination({ store, selected, continued });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30_000);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') update();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  const current = store.session(selected);
  const stale = continued !== current?.id && isQuickSessionStale(current, now);
  const readOnly = current?.state === 'finished';
  const [dismissedSwitch, setDismissedSwitch] = useState<string | null>(null);
  const switchDue = quickSwitchDue(state.record, current, account?.user.id, now);
  const prompt = current && switchDue ? nightPrompt(`switch:${current.id}`) : null;
  const switchNight =
    state.record.intent?.sessionId === current?.id
      ? (state.record.intent?.nightId ?? undefined)
      : undefined;
  function dismissSwitch() {
    if (!current || !prompt) return;
    prompt.dismiss(() => localStorage);
    setDismissedSwitch(current.id);
  }
  const writable = state.hydrated && !state.blocked && !readOnly && !stale;
  const pending = unresolvedQuickTransfers(state.record).find((o) => o.sessionId === current?.id);
  const run = useCallback((action: () => void) => {
    try {
      action();
      setIssue(null);
    } catch (e) {
      setIssue(e instanceof Error ? e.message : 'Couldn’t update this entry.');
    }
  }, []);
  const finishSession = useCallback(
    (id: string) => {
      run(() => {
        store.finish(id);
        setSelected(id);
        AccessibilityInfo.announceForAccessibility('Session finished');
      });
    },
    [run, store],
  );
  const handledActivity = useRef<string | null>(null);
  const owner = account?.user.id ?? 'guest';
  const activityOwner = useRef<string | null>(null);
  useLayoutEffect(() => {
    activityOwner.current = owner;
    return () => {
      activityOwner.current = null;
    };
  }, [owner, store]);
  useFocusEffect(
    useCallback(() => {
      if (!activityFinish) {
        handledActivity.current = null;
        return;
      }
      // The host may still be importing the first Quick Log tap from the journal.
      if (!current || !state.hydrated || handledActivity.current === activityFinish) return;
      handledActivity.current = activityFinish;
      router.setParams({ activityFinish: undefined });
      if (
        current.id !== activityFinish ||
        readOnly ||
        state.blocked ||
        pending ||
        quickLinkedNight(current)
      )
        return;
      void confirmAction(
        'Finish this session?',
        'Your entries stay saved in Quick Log history.',
        'Finish session',
      ).then((confirmed) => {
        const active = store.session();
        const latest = store.getSnapshot();
        if (
          confirmed &&
          activityOwner.current === owner &&
          latest.saved &&
          !latest.blocked &&
          active?.id === activityFinish &&
          active.state === 'active' &&
          !quickLinkedNight(active) &&
          !unresolvedQuickTransfers(latest.record).some(
            (operation) => operation.sessionId === active.id,
          )
        )
          finishSession(active.id);
      });
    }, [
      activityFinish,
      current,
      state.hydrated,
      state.blocked,
      readOnly,
      pending,
      router,
      store,
      owner,
      finishSession,
    ]),
  );
  function add(nightId?: string, switching = false) {
    if (!current) return;
    run(() => {
      const create = switching && Boolean(account) && !nightId;
      if (!pending)
        store.setIntent({
          sessionId: current.id,
          accountId: account?.user.id ?? null,
          nightId: nightId ?? null,
          destination: create ? 'create' : 'choose',
        });
      if (!store.getSnapshot().saved) throw new Error('Couldn’t save on this device');
      if (switching) {
        dismissSwitch();
        if (create) {
          router.push('/night/new');
          return;
        }
        if (!account) {
          authHandoff().remember(`/quick-transfer?scope=guest&sessionId=${current.id}`);
          router.push('/auth/sign-in');
          return;
        }
      }
      router.push({
        pathname: '/quick-transfer',
        params: {
          scope: scope === 'guest' ? 'guest' : 'account',
          sessionId: current.id,
          ...(nightId ? { nightId } : {}),
        },
      });
    });
  }
  function announce(text: string) {
    AccessibilityInfo.announceForAccessibility(text);
  }
  function log(kind: QuickKind) {
    run(() => {
      store.log(kind);
      setMenu(false);
      // Keep the device session selected if auth restoration completes after this tap.
      if (scope === 'guest' && !guest) router.setParams({ scope: 'guest' });
      setSelected(undefined);
      announce(
        `${quickKindLabel(kind)} logged. ${quickCountLabel(store.session()?.entries ?? [])}`,
      );
      setNow(Date.now());
      if (!reduced)
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    });
  }
  const entries = [...(current?.entries ?? [])]
    .filter((e) => !e.removedAt)
    .sort((a, b) => compareQuickEntries(b, a));
  const counts = quickCounts(entries);
  const canUndo =
    undo &&
    current?.state === 'active' &&
    current.entries.some(
      (e) =>
        e.id === undo.entryId && e.revision === undo.revision && !quickEntryLocked(state.record, e),
    );
  if (!pending && current && quickLinkedNight(current))
    return (
      <LinkedQuickLog
        key={`${scope}:${current.id}`}
        quick={current}
        writable={state.hydrated && !state.blocked}
        issue={issue ?? state.issue}
        onFinish={() =>
          run(() => {
            store.finish(current.id);
            setSelected(current.id);
          })
        }
        onStart={() =>
          run(() => {
            store.startNew();
            router.setParams({ sessionId: undefined });
            setSelected(undefined);
            setContinued(null);
          })
        }
      />
    );
  return (
    <Screen hidePermissionReminder contentStyle={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Action
          label="Back"
          onPress={() => {
            if (!account) completeIntroduction();
            if (router.canGoBack()) router.back();
            else router.replace(account ? '/' : '/welcome');
          }}
          style={{ alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="arrow-back" size={22} color={colors.primary} />
        </Action>
        <Text accessibilityRole="header" style={{ ...typography.sectionTitle, flex: 1 }}>
          Quick Log
        </Text>
        <Action
          label="Quick Log history"
          onPress={() =>
            router.push({
              pathname: '/quick-history',
              params: { scope: scope === 'guest' ? 'guest' : 'account' },
            })
          }
          style={{ alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="time-outline" size={24} color={colors.primary} />
        </Action>
        <Action
          label="Session options"
          expanded={menu}
          onPress={() => setMenu((v) => !v)}
          style={{ alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="ellipsis-horizontal" size={24} color={colors.primary} />
        </Action>
      </View>
      {menu ? (
        <Panel>
          <PrimaryButton
            label="Settings"
            variant="quiet"
            onPress={() => router.push(account ? '/account' : '/settings')}
          />
          <PrimaryButton
            label="Past quick sessions"
            variant="quiet"
            onPress={() =>
              router.push({
                pathname: '/quick-history',
                params: { scope: scope === 'guest' ? 'guest' : 'account' },
              })
            }
          />
          {account ? (
            <PrimaryButton
              label={scope === 'guest' ? 'Your account’s quick logs' : 'Guest logs on this device'}
              variant="quiet"
              onPress={() =>
                router.replace({
                  pathname: '/quick-log',
                  params: { scope: scope === 'guest' ? 'account' : 'guest' },
                })
              }
            />
          ) : null}
          <PrimaryButton
            label="Finish and start new"
            variant="quiet"
            disabled={!current || readOnly}
            onPress={() =>
              run(() => {
                store.startNew();
                router.setParams({ sessionId: undefined });
                setSelected(undefined);
                setContinued(null);
                setMenu(false);
              })
            }
          />
          <Text style={typography.body}>{QUICK_LOG_RETENTION}</Text>
          {current ? (
            <Text style={typography.body}>
              Started {new Date(current.createdAt).toLocaleString()}
            </Text>
          ) : null}
          {state.recoveryRaw ? (
            <PrimaryButton
              label="Copy saved data for recovery"
              variant="secondary"
              onPress={() => {
                void Clipboard.setStringAsync(state.recoveryRaw ?? '')
                  .then(() => announce('Recovery data copied'))
                  .catch(() => setIssue('Could not copy recovery data. Try again.'));
              }}
            />
          ) : null}
        </Panel>
      ) : null}
      {current && prompt && dismissedSwitch !== current.id && prompt.visible(() => localStorage) ? (
        <Panel style={{ backgroundColor: colors.primarySoft, gap: 10, padding: 16 }}>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={typography.sectionTitle}
          >
            {QUICK_SWITCH.title}
          </Text>
          <Text style={typography.body}>{QUICK_SWITCH.benefits}</Text>
          <PrimaryButton
            label={account ? QUICK_SWITCH.action : 'Sign in to switch'}
            disabled={!writable}
            onPress={() => add(switchNight, true)}
          />
          <PrimaryButton label="Keep Quick Log" variant="quiet" onPress={dismissSwitch} />
        </Panel>
      ) : null}
      <SessionTally
        drinks={counts.drink}
        chasers={counts.chaser}
        scope={scope === 'guest' ? 'Guest session' : 'Account session'}
        status={
          readOnly
            ? 'Session finished'
            : entries.length
              ? quickRelativeTime(current, now)
              : undefined
        }
      />
      {stale && current ? (
        <Panel>
          <Text style={typography.body}>
            Session from{' '}
            {new Date(current.createdAt).toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
            })}
          </Text>
          <PrimaryButton label="Continue this session" onPress={() => setContinued(current.id)} />
          <PrimaryButton
            label="Start new"
            variant="secondary"
            onPress={() =>
              run(() => {
                store.startNew();
                router.setParams({ sessionId: undefined });
                setSelected(undefined);
                setContinued(null);
              })
            }
          />
        </Panel>
      ) : null}
      {!state.record.eligible && !readOnly ? (
        <Choice
          label="I am 18 or older and meet the local legal drinking age."
          selected={false}
          onPress={() => run(() => store.acknowledgeEligibility())}
        />
      ) : null}
      <QuickLogControls
        label="Log drink"
        accessibleLabel="Log one drink"
        disabled={!writable || !state.record.eligible}
        canUndo={Boolean(canUndo)}
        undoDisabled={false}
        undoLabel="Undo last action"
        onLog={() => log('drink')}
        onShot={() => log('shot')}
        onChaser={() => log('chaser')}
        onUndo={() =>
          run(() => {
            if (undo) store.undo(undo);
            announce('Action undone');
          })
        }
      >
        <Text style={typography.body}>
          {quickShotLabel(entries) || 'Chasers are non-alcoholic.'}
        </Text>
      </QuickLogControls>
      {!switchDue &&
      account &&
      current &&
      !pending &&
      !stale &&
      !readOnly &&
      availableQuickEntries(current).length > 0 &&
      (!current.claimedBy || current.claimedBy === account.user.id) &&
      (!state.record.intent?.accountId || state.record.intent.accountId === account.user.id) ? (
        <ActiveNightOffer
          key={`${account.user.id}:${current.id}`}
          disabled={state.blocked}
          onReview={add}
        />
      ) : null}
      {issue || state.issue ? (
        <View style={{ gap: 8 }}>
          <Notice error message={issue ?? state.issue ?? ''} />
          {state.issue ? (
            <PrimaryButton
              label="Retry saving"
              variant="secondary"
              onPress={() => store.retrySave()}
            />
          ) : null}
        </View>
      ) : null}
      {account && syncIssue ? (
        <Panel>
          <Notice message={syncIssue} />
          <PrimaryButton label="Retry account saving" variant="quiet" onPress={retrySync} />
        </Panel>
      ) : null}
      <Panel style={{ paddingVertical: expanded ? 12 : 4, paddingHorizontal: 16, borderWidth: 0 }}>
        <Action
          label="Recent activity"
          expanded={expanded}
          onPress={() => setExpanded((v) => !v)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', flex: 1 }}>
            Recent activity
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            color={colors.primary}
            size={22}
          />
        </Action>
        {expanded && !entries.length ? <Text style={typography.body}>No entries yet.</Text> : null}
        {expanded
          ? entries.map((e) => (
              <View key={e.id} style={{ gap: 6, paddingVertical: 8 }}>
                <Text style={{ ...typography.body, color: colors.text }}>
                  {quickKindLabel(e.kind)} ·{' '}
                  {new Date(e.recordedAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </Text>
                {e.destination ? (
                  <PrimaryButton
                    label="Added to a night · Open night"
                    variant="quiet"
                    onPress={() => {
                      if (e.destination) router.push(`/night/${e.destination.nightId}`);
                    }}
                  />
                ) : quickEntryLocked(state.record, e) ? (
                  <Text style={typography.body}>Checking whether this entry was added</Text>
                ) : !readOnly ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <PrimaryButton
                      label={`Change to ${quickKindLabel(quickCorrectionKind(e.kind))}`}
                      variant="quiet"
                      onPress={() =>
                        run(() => {
                          store.correct(e.sessionId, e.id, quickCorrectionKind(e.kind));
                          announce('Entry corrected');
                        })
                      }
                    />
                    <PrimaryButton
                      label="Remove"
                      variant="quiet"
                      onPress={() =>
                        run(() => {
                          store.correct(e.sessionId, e.id, 'remove');
                          announce('Entry removed');
                        })
                      }
                    />
                  </View>
                ) : null}
              </View>
            ))
          : null}
      </Panel>
      {current && (pending || availableQuickEntries(current).length > 0) ? (
        <PrimaryButton
          label={pending ? 'Check adding logs to a night' : 'Add to a night'}
          variant="secondary"
          disabled={state.blocked}
          onPress={() => add()}
        />
      ) : null}
      {current &&
        (!readOnly ? (
          <PrimaryButton
            label="Finish session"
            variant="quiet"
            onPress={() => finishSession(current.id)}
          />
        ) : (
          <>
            <PrimaryButton
              label="Start another session"
              variant="quiet"
              onPress={() =>
                run(() => {
                  store.startNew();
                  router.setParams({ sessionId: undefined });
                  setSelected(undefined);
                  setContinued(null);
                })
              }
            />
            {!current.entries.some((e) => e.destination) && !pending ? (
              <PrimaryButton
                label="Reopen session"
                variant="quiet"
                onPress={() =>
                  run(() => {
                    store.reopen(current.id);
                  })
                }
              />
            ) : null}
          </>
        ))}
      {!account ? (
        <PrimaryButton
          label="Sign in / Create account"
          variant="quiet"
          onPress={() =>
            run(() => {
              if (store.getSnapshot().record.sessions.length && !store.getSnapshot().saved)
                throw new Error(
                  'Save your logs on this device before signing in. They are still here.',
                );
              router.push({
                pathname: '/quick-benefits',
                params: {
                  next: `/quick-log?scope=account${current ? `&sessionId=${current.id}` : ''}`,
                },
              });
            })
          }
        />
      ) : null}
      <QuickLogAds />
      <LegalLinks />
      <Text style={{ ...typography.body, color: colors.muted, fontSize: 12 }}>
        Take your time. DWD cannot determine sobriety or driving safety.
      </Text>
    </Screen>
  );
}
