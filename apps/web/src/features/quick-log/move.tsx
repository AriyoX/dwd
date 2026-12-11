'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import origins from '@dwd/core/site-origins.json';
import { quickSyncFingerprint, unresolvedQuickTransfers } from '@dwd/core';
import {
  createGuestQuickLogBackup,
  readGuestQuickLogBackup,
  type GuestQuickLogBackup,
  type PendingDrinkLog,
  type QuickLogStore,
} from '@dwd/contracts';
import { BrowserPendingLogStore } from '@/adapters/pending-log-store.browser';
import { Button } from '@/components/ui/button';
import { useLegacySite } from './move-link';
import { useBrowserQuickLog, useQuickStoreState } from './provider';

export function QuickLogMove() {
  const legacy = useLegacySite();
  const { store, session, sessionResolved } = useBrowserQuickLog();
  const accountId = session?.user.id;

  return (
    <section className="card stack" aria-labelledby="move-logs">
      <h1 id="move-logs">Move your logs</h1>
      {legacy ? (
        <p>
          Use the browser or installed dwd app where you logged. Sync or download your logs here
          before switching.
        </p>
      ) : null}
      {!store || !sessionResolved ? (
        <p role="status">Checking this device…</p>
      ) : accountId ? (
        store.scope !== 'guest' ? (
          <AccountQuickLogs store={store} />
        ) : (
          <p role="status">Opening your account logs…</p>
        )
      ) : (
        <GuestBackup store={store} legacy={legacy} />
      )}
      {legacy && sessionResolved ? <PendingNightLogs accountId={accountId} /> : null}
      {legacy ? (
        <>
          <p>
            Finish any photo uploads here. Keep your old install until you’ve checked your logs on
            dwd.ug.
          </p>
          <a
            className="button button-secondary"
            href={`${origins.productionOrigin}/quick-log/move`}
          >
            Open dwd.ug
          </a>
        </>
      ) : (
        <Link href="/quick-log/history">View Quick Log history</Link>
      )}
    </section>
  );
}

function AccountQuickLogs({ store }: { store: QuickLogStore }) {
  const { record, issue } = useQuickStoreState(store);
  const { syncChecked, syncIssue, retrySync } = useBrowserQuickLog();
  const transfer = unresolvedQuickTransfers(record)[0];
  const waiting = record.sessions.some(
    (session) => record.synced[session.id] !== quickSyncFingerprint(session),
  );
  return (
    <section className="stack" aria-label="Account Quick Log">
      <p role="status">
        {issue ??
          syncIssue ??
          (!syncChecked || waiting
            ? 'Checking Quick Log sync…'
            : 'Quick Log is saved to your account.')}
      </p>
      {issue || syncIssue ? (
        <Button type="button" variant="secondary" onClick={retrySync}>
          Retry Quick Log sync
        </Button>
      ) : null}
      {transfer ? (
        <Link href={`/quick-log?scope=account&sessionId=${transfer.sessionId}`}>
          Review a Quick Log transfer
        </Link>
      ) : null}
    </section>
  );
}

function GuestBackup({ store, legacy }: { store: QuickLogStore; legacy: boolean }) {
  const { record, blocked, issue: readIssue } = useQuickStoreState(store);
  const { writable, issue: writerIssue, retry } = useBrowserQuickLog();
  const [backup, setBackup] = useState<GuestQuickLogBackup | null>(null);
  const [reading, setReading] = useState(false);
  const [status, setStatus] = useState('');
  const [issue, setIssue] = useState('');
  const guestBackup = createGuestQuickLogBackup(record);

  function download() {
    if (!guestBackup) return;
    const file = new Blob([JSON.stringify(guestBackup)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dwd-guest-quick-log.json';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Keep this file private. Restore it on dwd.ug before removing your old install.');
  }

  async function chooseFile(file: File | undefined) {
    setBackup(null);
    setIssue('');
    setStatus('');
    if (!file) return;
    setReading(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a dwd guest backup under 10 MB.');
      setBackup(readGuestQuickLogBackup(await file.text()));
    } catch (error) {
      setIssue(error instanceof Error ? error.message : 'Couldn’t open this backup.');
    } finally {
      setReading(false);
    }
  }

  function restore() {
    if (!backup || !writable) return;
    try {
      store.restoreGuestBackup(backup);
      setBackup(null);
      setIssue('');
      setStatus('Guest logs are saved on this device.');
    } catch (error) {
      setIssue(error instanceof Error ? error.message : 'Couldn’t restore this backup.');
    }
  }

  return (
    <section className="stack" aria-labelledby="guest-logs-heading">
      <h2 id="guest-logs-heading">Guest Quick Log</h2>
      {legacy ? <Link href="/login?next=%2Fquick-log%2Fmove">Sign in to sync logs</Link> : null}
      {guestBackup ? (
        <Button type="button" variant="secondary" onClick={download}>
          Download guest logs
        </Button>
      ) : legacy && !readIssue ? (
        <p>No unclaimed guest logs on this device.</p>
      ) : null}
      {!legacy ? (
        <>
          <label className="field">
            Guest backup file
            <input
              type="file"
              accept=".json,application/json"
              disabled={reading}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                void chooseFile(file);
              }}
            />
          </label>
          {backup ? (
            <Button type="button" disabled={!writable || blocked} onClick={restore}>
              Restore guest logs
            </Button>
          ) : null}
          {backup && writerIssue ? (
            <Button type="button" variant="secondary" onClick={retry}>
              Retry opening device storage
            </Button>
          ) : null}
        </>
      ) : null}
      <p role="status" className={status ? undefined : 'sr-only'}>
        {status}
      </p>
      {issue || readIssue || (backup && writerIssue) ? (
        <p role="alert">{issue || readIssue || writerIssue}</p>
      ) : null}
    </section>
  );
}

function PendingNightLogs({ accountId }: { accountId: string | undefined }) {
  const [records, setRecords] = useState<PendingDrinkLog[] | null | undefined>();
  useEffect(() => {
    const store = new BrowserPendingLogStore();
    let mounted = true;
    const read = () => {
      if (mounted) setRecords(store.readForRecovery());
    };
    queueMicrotask(read);
    window.addEventListener('focus', read);
    window.addEventListener('storage', read);
    return () => {
      mounted = false;
      window.removeEventListener('focus', read);
      window.removeEventListener('storage', read);
    };
  }, []);

  const ownerNights = new Map<string, number>();
  for (const record of records ?? []) {
    if (record.actorUserId === accountId) {
      ownerNights.set(record.nightId, (ownerNights.get(record.nightId) ?? 0) + 1);
    }
  }
  return (
    <section className="stack" aria-labelledby="pending-nights-heading">
      <h2 id="pending-nights-heading">Pending night logs</h2>
      {records === undefined ? <p role="status">Checking pending entries…</p> : null}
      {records === null ? (
        <p role="alert">
          Couldn’t read pending entries. Keep this browser’s data and try again here.
        </p>
      ) : null}
      {records && !records.length ? <p>No pending night logs on this device.</p> : null}
      {records?.some((record) => record.actorUserId !== accountId) ? (
        <p>Sign in with the account that recorded the entries to review them.</p>
      ) : null}
      {ownerNights.size ? (
        <ul>
          {[...ownerNights].map(([night, count], index) => (
            <li key={night}>
              <Link href={`/night/${night}`}>
                Review {count} pending {count === 1 ? 'entry' : 'entries'}
                {ownerNights.size > 1 ? ` in night ${index + 1}` : ''}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
