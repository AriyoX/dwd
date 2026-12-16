'use client';

import { useCookiePreferences } from '@/features/privacy/cookie-preferences';
import { QuickLogControls } from '@/features/quick-log/log-controls';
import styles from './landing.module.css';

type Entry = 'drink' | 'chaser';

// This illustrative demo is separate from actual logs; persistence requires cookie opt-in.
export function NightPreview() {
  const { ready, demo: entries, updateDemo, optional, previewLayout } = useCookiePreferences();
  const drinks = entries.filter((entry) => entry === 'drink').length;
  const chasers = entries.length - drinks;

  function add(entry: Entry) {
    updateDemo([...entries, entry]);
  }

  return (
    <div className={styles['previewStage']} data-preview-layout={previewLayout}>
      <section className={styles['receipt']} aria-label="Interactive drink log preview">
        <header className={styles['receiptHeader']}>
          <h3>Try Quick Log</h3>
          <span>Demo</span>
        </header>
        <dl className={styles['counts']} aria-live="polite" aria-atomic="true">
          <div>
            <dt>Drinks</dt>
            <dd>{String(drinks).padStart(2, '0')}</dd>
          </div>
          <div>
            <dt>Chasers</dt>
            <dd>{String(chasers).padStart(2, '0')}</dd>
          </div>
        </dl>
        <QuickLogControls
          label="Log drink"
          accessibleLabel="Add a drink to the preview"
          chaserLabel="Add a chaser to the preview"
          undoLabel="Undo last preview entry"
          disabled={!ready}
          canUndo={entries.length > 0}
          onLog={() => add('drink')}
          onChaser={() => add('chaser')}
          onUndo={() => updateDemo(entries.slice(0, -1))}
        />
        <p className={styles['receiptBottom']}>
          {optional ? 'Demo saved in this browser.' : 'Demo resets on reload.'}
        </p>
        <div className={styles['receiptRule']} aria-hidden="true" />
      </section>
    </div>
  );
}
