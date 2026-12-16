'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Camera, HeartHandshake, Moon, Settings2, Users } from 'lucide-react';
import { formatNightDateTime, type NightSnapshot } from '@dwd/core';
import { Wordmark } from '@/components/layout/wordmark';
import { Button } from '@/components/ui/button';
import styles from './night-logger.module.css';
export type NightSegment = 'tonight' | 'group' | 'more';
export function NightFrame({
  snapshot,
  segment,
  onSegment,
  onHelp,
  onFinish,
  busy,
  connection,
  remainingText,
  overdue = false,
  sample = false,
  compact = false,
  children,
}: {
  snapshot: NightSnapshot;
  segment: NightSegment;
  onSegment: (segment: NightSegment) => void;
  onHelp: () => void;
  onFinish?: () => void;
  busy?: boolean;
  connection: 'connected' | 'offline' | 'reconnecting';
  remainingText: string;
  overdue?: boolean;
  sample?: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  if (compact) return <div className="stack">{children}</div>;
  return (
    <main className="page-shell active-night-shell" id="main-content">
      <header className={`night-header ${styles['header']}`}>
        <div className="row-between">
          <Wordmark />
          <div className="row">
            <span
              className={`pill${connection === 'connected' ? ' pill-online' : connection === 'offline' ? ' pill-warning' : ''}`}
            >
              {sample
                ? 'Tour practice'
                : connection === 'connected'
                  ? 'Connected'
                  : connection === 'offline'
                    ? 'Offline'
                    : 'Reconnecting'}
            </span>
            {onFinish && segment !== 'more' && (
              <Button type="button" variant="ghost" disabled={busy} onClick={onFinish}>
                {snapshot.currentUserId === snapshot.night.hostUserId ? 'End night' : 'Leave night'}
              </Button>
            )}
          </div>
        </div>
        <div className={styles['title']}>
          <div className="row-between">
            <h1>{snapshot.night.title}</h1>
            {!sample && (
              <Link
                className="button button-ghost"
                href={`/night/${snapshot.night.id}/photos`}
                prefetch={false}
              >
                <Camera size={18} aria-hidden="true" /> Memories
              </Link>
            )}
          </div>
          <span className="muted small">
            {overdue ? 'Planned time ended' : remainingText} ·{' '}
            <time
              dateTime={snapshot.night.endsAt}
              title={formatNightDateTime(snapshot.night.endsAt, snapshot.night.timezone)}
            >
              Ends{' '}
              {new Date(snapshot.night.endsAt).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: snapshot.night.timezone,
                timeZoneName: 'short',
              })}
            </time>
          </span>
        </div>
      </header>

      {children}
      <Button type="button" variant="secondary" full data-tour="help" onClick={onHelp}>
        <HeartHandshake aria-hidden="true" size={21} /> Get help
      </Button>

      <nav className="segment-nav" aria-label="Night views">
        <button
          className={segment === 'tonight' ? 'active' : ''}
          aria-pressed={segment === 'tonight'}
          type="button"
          onClick={() => onSegment('tonight')}
        >
          <Moon aria-hidden="true" size={19} /> Tonight
        </button>
        <button
          className={segment === 'group' ? 'active' : ''}
          data-tour="group"
          aria-pressed={segment === 'group'}
          type="button"
          onClick={() => onSegment('group')}
        >
          <Users aria-hidden="true" size={19} /> Group
        </button>
        <button
          className={segment === 'more' ? 'active' : ''}
          aria-pressed={segment === 'more'}
          type="button"
          onClick={() => onSegment('more')}
        >
          <Settings2 aria-hidden="true" size={19} /> Manage
        </button>
      </nav>
    </main>
  );
}
