'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, ChevronDown, History, MoreHorizontal } from 'lucide-react';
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
import type { QuickLogStore } from '@dwd/contracts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useBrowserQuickLog, useQuickStoreState } from './provider';
import styles from './quick-log.module.css';
import { QuickLogAds } from './floating-ads';
import { LinkedQuickLogger } from './linked-logger';
import { SessionTally } from './session-tally';
import { nightPrompt } from '@dwd/contracts';
import { ActiveNightOffer } from './active-night-offer';
import { QuickLogControls } from './log-controls';

export function QuickLogger({
  history = false,
  homepage = false,
}: {
  history?: boolean;
  homepage?: boolean;
}) {
  const context = useBrowserQuickLog();
  const params = useSearchParams();
  if (!context.store) return <p role="status">Opening device logs…</p>;
  return (
    <Logger
      key={`${context.store.scope}:${history}:${params.get('sessionId') ?? ''}`}
      store={context.store}
      history={history}
      homepage={homepage}
    />
  );
}
function Logger({
  store,
  history,
  homepage,
}: {
  store: QuickLogStore;
  history: boolean;
  homepage: boolean;
}) {
  const state = useQuickStoreState(store);
  const {
    writable,
    issue: storageIssue,
    retry,
    session: account,
    pinGuest,
    syncIssue,
    retrySync,
  } = useBrowserQuickLog();
  const params = useSearchParams();
  const router = useRouter();
  const [selected, setSelected] = useState(params.get('sessionId'));

  const undo = state.record.undo;
  const [message, setMessage] = useState('');
  const [issue, setIssue] = useState<string | null>(null);
  const [continued, setContinued] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const options = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (options.current && !options.current.contains(event.target as Node))
        options.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && options.current?.open) {
        options.current.open = false;
        options.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  const current = store.session(selected);
  const suffix = `?scope=${store.scope === 'guest' ? 'guest' : 'account'}`;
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
  const enabled =
    writable && state.hydrated && !state.blocked && !readOnly && !stale && state.record.eligible;
  const pending = unresolvedQuickTransfers(state.record).find((o) => o.sessionId === current?.id);
  const entries = [...(current?.entries ?? [])]
    .filter((e) => !e.removedAt)
    .sort((a, b) => compareQuickEntries(b, a));
  const counts = quickCounts(entries);
  const historySessions = state.record.sessions
    .filter(
      (s) =>
        (store.scope !== 'guest' || !s.claimedBy) && s.entries.some((entry) => !entry.removedAt),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
  const canUndo =
    undo &&
    current?.state === 'active' &&
    current.entries.some(
      (e) =>
        e.id === undo.entryId && e.revision === undo.revision && !quickEntryLocked(state.record, e),
    );
  function run(action: () => void) {
    try {
      action();
      setIssue(null);
    } catch (e) {
      setIssue(e instanceof Error ? e.message : 'Couldn’t update this entry.');
    }
  }
  function closeOptions() {
    if (!options.current?.open) return;
    if (options.current.contains(document.activeElement))
      options.current.querySelector('summary')?.focus();
    options.current.open = false;
  }
  function log(kind: QuickKind) {
    run(() => {
      store.log(kind);
      closeOptions();
      if (store.scope === 'guest') pinGuest();
      setSelected(null);
      setMessage(
        `${quickKindLabel(kind)} logged. ${quickCountLabel(store.session()?.entries ?? [])}`,
      );
      setNow(Date.now());
    });
  }
  function startNew() {
    run(() => {
      store.startNew();
      closeOptions();
      window.history.replaceState(null, '', `/quick-log${suffix}`);
      setSelected(null);
      setContinued(null);
    });
  }
  function add(nightId?: string, switching = false) {
    run(() => {
      if (!current) return;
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
          const next = `/quick-log/add?scope=guest&sessionId=${current.id}`;
          router.push(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
      }
      router.push(
        `/quick-log/add?scope=${store.scope === 'guest' ? 'guest' : 'account'}&sessionId=${current.id}${nightId ? `&nightId=${nightId}` : ''}`,
      );
    });
  }
  if (!history && !pending && current && quickLinkedNight(current))
    return (
      <>
        {issue || state.issue ? <p role="alert">{issue ?? state.issue}</p> : null}
        <LinkedQuickLogger
          key={`${store.scope}:${current.id}`}
          quick={current}
          controls={{
            finished: readOnly,
            writable: writable && !state.blocked,
            onFinish: () =>
              run(() => {
                store.finish(current.id);
                setSelected(current.id);
              }),
            onStart: startNew,
          }}
        />
      </>
    );
  return (
    <div className={styles['logger']}>
      <header className={styles['header']}>
        {!homepage ? (
          <Link
            className="button button-ghost"
            href={history ? `/quick-log${suffix}` : account ? '/home' : '/'}
            aria-label="Back"
          >
            <ArrowLeft size={22} aria-hidden="true" />
          </Link>
        ) : null}
        <h1 className={homepage ? styles['homepageHeading'] : undefined}>
          {history ? 'Past quick sessions' : homepage ? 'Just log it.' : 'Quick Log'}
        </h1>
        {!history ? (
          <Link
            className={`button button-ghost ${styles['historyShortcut']}`}
            href={`/quick-log/history${suffix}`}
            aria-label="Quick Log history"
          >
            <History size={22} aria-hidden="true" />
          </Link>
        ) : null}
        <details ref={options} className={styles['options']}>
          <summary className="button button-ghost" aria-label="Session options">
            <MoreHorizontal size={24} aria-hidden="true" />
          </summary>
          <div className={`stack card ${styles['menu']}`}>
            <Link className="button button-ghost" href={`/quick-log/history${suffix}`}>
              <History size={18} aria-hidden="true" /> Past quick sessions
            </Link>
            {account ? (
              <Link
                className="button button-ghost"
                href={`/quick-log?scope=${store.scope === 'guest' ? 'account' : 'guest'}`}
              >
                {store.scope === 'guest'
                  ? 'Your account’s quick logs'
                  : 'Guest logs on this device'}
              </Link>
            ) : null}
            {!history && current && !readOnly ? (
              <Button type="button" variant="ghost" disabled={!writable} onClick={startNew}>
                Finish and start new
              </Button>
            ) : null}
            <p className="muted small">{QUICK_LOG_RETENTION}</p>
            {current ? (
              <p className="muted small">Started {new Date(current.createdAt).toLocaleString()}</p>
            ) : null}
            {state.recoveryRaw ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    const blob = new Blob([state.recoveryRaw ?? ''], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'dwd-quick-log-recovery.json';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Save original data for recovery
                </Button>
                <pre className={styles['recovery']}>{state.recoveryRaw}</pre>
              </>
            ) : null}
          </div>
        </details>
      </header>
      {storageIssue ? (
        <div className="notice-box" role="status">
          {storageIssue}
          <Button type="button" variant="ghost" onClick={retry}>
            Try this tab again
          </Button>
        </div>
      ) : null}
      {history ? (
        <>
          {historySessions.length ? (
            historySessions.map((s) => {
              const linked = quickLinkedNight(s);
              const entries = s.entries.filter((entry) => !entry.removedAt);
              const remaining = availableQuickEntries(s).length;
              return (
                <Card key={s.id} className={`stack ${styles['historyCard']}`}>
                  <div className={styles['historyMeta']}>
                    <time dateTime={s.createdAt}>
                      {new Date(s.createdAt).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                      {' · '}
                      {new Date(s.createdAt).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </time>
                    <span className="pill">
                      {linked
                        ? 'Added to a night'
                        : s.state === 'active'
                          ? 'In progress'
                          : 'Finished'}
                    </span>
                  </div>
                  <div className={styles['historyCounts']}>
                    <p className="muted small">
                      {linked ? 'Earlier Quick Log entries' : 'Quick Log session'}
                    </p>
                    <h2>{quickCountLabel(entries)}</h2>
                  </div>
                  {quickShotLabel(entries) && (
                    <p className="muted small">{quickShotLabel(entries)}</p>
                  )}
                  {linked ? (
                    <p className="muted small">
                      {remaining
                        ? `${remaining} ${remaining === 1 ? 'entry still' : 'entries still'} to add.`
                        : 'View current totals in the night.'}
                    </p>
                  ) : null}
                  <div className={styles['historyActions']}>
                    {linked ? (
                      <Link className="button button-secondary" href={`/night/${linked.nightId}`}>
                        Open night <ArrowUpRight size={18} aria-hidden="true" />
                      </Link>
                    ) : null}
                    <Link
                      className={`button ${linked ? 'button-ghost' : 'button-secondary'}`}
                      href={`/quick-log?scope=${store.scope === 'guest' ? 'guest' : 'account'}&sessionId=${s.id}`}
                    >
                      Open session
                    </Link>
                  </div>
                  <details className={styles['historyOptions']}>
                    <summary>
                      Session options <ChevronDown size={18} aria-hidden="true" />
                    </summary>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={
                        !writable ||
                        unresolvedQuickTransfers(state.record).some((o) => o.sessionId === s.id)
                      }
                      onClick={() =>
                        run(() => {
                          if (
                            s.entries.length &&
                            !window.confirm(
                              store.scope !== 'guest'
                                ? 'Remove this device’s copy? Your account history is kept and may restore it when syncing.'
                                : s.entries.some((e) => e.destination)
                                  ? 'Delete this local session? Entries already added to a night stay in that night.'
                                  : 'Delete this local session and its entries?',
                            )
                          )
                            return;
                          store.deleteSession(s.id);
                        })
                      }
                    >
                      Delete local session
                    </Button>
                  </details>
                </Card>
              );
            })
          ) : (
            <p className="muted">No past quick sessions yet.</p>
          )}
        </>
      ) : (
        <>
          {current &&
          prompt &&
          dismissedSwitch !== current.id &&
          prompt.visible(() => localStorage) ? (
            <aside className={styles['offer']} aria-label="Switch to a planned night">
              <strong role="status">{QUICK_SWITCH.title}</strong>
              <p className="small">{QUICK_SWITCH.benefits}</p>
              <div className="row">
                <Button type="button" disabled={!enabled} onClick={() => add(switchNight, true)}>
                  {account ? QUICK_SWITCH.action : 'Sign in to switch'}
                </Button>
                <Button type="button" variant="ghost" onClick={dismissSwitch}>
                  Keep Quick Log
                </Button>
              </div>
            </aside>
          ) : null}
          <SessionTally
            drinks={counts.drink}
            chasers={counts.chaser}
            scope={store.scope === 'guest' ? 'Guest session' : 'Account session'}
            status={
              readOnly
                ? 'Session finished'
                : entries.length
                  ? quickRelativeTime(current, now)
                  : undefined
            }
          />
          {stale && current ? (
            <Card className="stack">
              <p>
                Session from{' '}
                {new Date(current.createdAt).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                })}
              </p>
              <Button type="button" onClick={() => setContinued(current.id)}>
                Continue this session
              </Button>
              <Button type="button" variant="secondary" disabled={!writable} onClick={startNew}>
                Start new
              </Button>
            </Card>
          ) : null}
          {!state.record.eligible && !readOnly ? (
            <label className={styles['eligibility']}>
              <input
                type="checkbox"
                checked={false}
                disabled={!writable || state.blocked}
                onChange={() => run(() => store.acknowledgeEligibility())}
              />
              I am 18 or older and meet the local legal drinking age.
            </label>
          ) : null}
          <QuickLogControls
            label="Log drink"
            accessibleLabel="Log one drink"
            disabled={!enabled}
            canUndo={Boolean(canUndo)}
            undoDisabled={!writable}
            chaserLabel="Log one non-alcoholic chaser"
            undoLabel="Undo last action"
            onLog={() => log('drink')}
            onShot={() => log('shot')}
            onChaser={() => log('chaser')}
            onUndo={() =>
              run(() => {
                if (undo) store.undo(undo);
                setMessage('Action undone');
              })
            }
          >
            <p className={styles['announcement']} role="status" aria-live="polite">
              {message}
            </p>
            <p className="muted small">{quickShotLabel(entries) || 'Chasers are non-alcoholic.'}</p>
          </QuickLogControls>
          {!switchDue &&
            account &&
            current &&
            !pending &&
            !stale &&
            !readOnly &&
            availableQuickEntries(current).length > 0 &&
            (!current.claimedBy || current.claimedBy === account.user.id) &&
            (!state.record.intent?.accountId ||
              state.record.intent.accountId === account.user.id) && (
              <ActiveNightOffer
                key={`${account.user.id}:${current.id}`}
                onReview={add}
                disabled={!writable || state.blocked}
              />
            )}
          <details className={styles['recent']}>
            <summary>
              Recent activity <ChevronDown size={18} aria-hidden="true" />
            </summary>
            {!entries.length ? <p className="muted small">No entries yet.</p> : null}
            {entries.map((e) => (
              <div key={e.id} className={styles['entry']}>
                <strong>
                  {quickKindLabel(e.kind)} ·{' '}
                  {new Date(e.recordedAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </strong>
                {e.destination ? (
                  <Link href={`/night/${e.destination.nightId}`}>
                    Added to a night · Open night
                  </Link>
                ) : quickEntryLocked(state.record, e) ? (
                  <p className="muted small">Checking whether this entry was added</p>
                ) : !readOnly ? (
                  <div className={styles['controls']}>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={!writable}
                      onClick={() =>
                        run(() => {
                          store.correct(e.sessionId, e.id, quickCorrectionKind(e.kind));
                          setMessage('Entry corrected');
                        })
                      }
                    >
                      Change to {quickKindLabel(quickCorrectionKind(e.kind))}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={!writable}
                      onClick={() =>
                        run(() => {
                          store.correct(e.sessionId, e.id, 'remove');
                          setMessage('Entry removed');
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </details>
          {current && (
            <div className={styles['sessionActions']}>
              {(pending || availableQuickEntries(current).length > 0) && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!writable || state.blocked}
                  onClick={() => add()}
                >
                  {pending ? 'Check adding logs to a night' : 'Add to a night'}
                </Button>
              )}
              {!readOnly ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!writable}
                  onClick={() =>
                    run(() => {
                      store.finish(current.id);
                      setSelected(current.id);
                      setMessage('Session finished');
                    })
                  }
                >
                  Finish session
                </Button>
              ) : (
                <>
                  <Button type="button" variant="ghost" disabled={!writable} onClick={startNew}>
                    Start another session
                  </Button>
                  {!current.entries.some((e) => e.destination) && !pending ? (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={!writable}
                      onClick={() =>
                        run(() => {
                          store.reopen(current.id);
                        })
                      }
                    >
                      Reopen session
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          )}
        </>
      )}
      {syncIssue && account ? (
        <div className="notice-box" role="status">
          {syncIssue}
          <Button type="button" variant="ghost" onClick={retrySync}>
            Retry account saving
          </Button>
        </div>
      ) : null}
      {issue || state.issue ? (
        <div className="error-box" role="alert">
          {issue ?? state.issue}
          {state.issue ? (
            <Button
              type="button"
              variant="ghost"
              disabled={!writable}
              onClick={() => store.retrySave()}
            >
              Retry saving
            </Button>
          ) : null}
        </div>
      ) : null}
      {!history ? <QuickLogAds /> : null}
    </div>
  );
}
