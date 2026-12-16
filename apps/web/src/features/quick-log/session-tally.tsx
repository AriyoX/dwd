import type { ReactNode } from 'react';
import styles from './quick-log.module.css';

export function SessionTally({
  drinks,
  chasers,
  scope,
  status,
}: {
  drinks: number;
  chasers: number;
  scope: ReactNode;
  status?: ReactNode;
}) {
  return (
    <div className={styles['tally']}>
      <div className={styles['tallyHeader']}>
        {scope}
        {status ? <span>{status}</span> : null}
      </div>
      <p className={styles['tallyCounts']}>
        <span className={styles['count']}>
          <b data-testid="drink-count">{drinks}</b> <span>{drinks === 1 ? 'drink' : 'drinks'}</span>
        </span>
        <span className="visually-hidden">{' · '}</span>
        <span className={styles['count']}>
          <b>{chasers}</b> <span>{chasers === 1 ? 'chaser' : 'chasers'}</span>
        </span>
      </p>
    </div>
  );
}
