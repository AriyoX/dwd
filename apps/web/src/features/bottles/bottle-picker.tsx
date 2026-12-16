'use client';
import { useRef, useState } from 'react';
import { CircleHelp, Search, Wine, ChevronDown } from 'lucide-react';
import {
  bottleDescription,
  bottleHelp,
  bottleIllustration,
  searchBottles,
  type BottlePreset,
} from '@dwd/core';
import styles from './bottle-picker.module.css';

export function BottleHint() {
  return (
    <details className={styles['hint']}>
      <summary>
        <CircleHelp size={18} aria-hidden />
        How sharing works
      </summary>
      <p className="small">{bottleHelp}</p>
    </details>
  );
}

export function BottleArt({
  label,
  fraction = 1,
  large = false,
}: {
  label: string;
  fraction?: number;
  large?: boolean;
}) {
  const svg = bottleIllustration(label, fraction);
  return svg ? (
    <span
      aria-hidden
      className={large ? styles['large'] : styles['icon']}
      style={{ backgroundImage: 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")' }}
    />
  ) : (
    <Wine size={22} aria-hidden />
  );
}

export function BottlePicker({ onPick }: { onPick: (item: BottlePreset) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(5);
  const trigger = useRef<HTMLButtonElement>(null);
  const results = searchBottles(query);
  function close() {
    setOpen(false);
    setQuery('');
    setLimit(5);
    trigger.current?.focus();
  }
  return (
    <div className={styles['picker']}>
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Search size={19} aria-hidden />
        Find a bottle
        <ChevronDown size={18} aria-hidden />
      </button>
      {open && (
        <>
          <input
            aria-label="Search by name or type"
            className="input"
            type="search"
            placeholder="Name or type"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(5);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault();
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
              }
            }}
          />
          {!results.length && (
            <p role="status" className="small">
              No match. Enter the bottle name below.
            </p>
          )}
          {results.slice(0, limit).map((item) => (
            <button
              type="button"
              key={item.label}
              onClick={() => {
                close();
                onPick(item);
              }}
            >
              <BottleArt label={item.label} />
              <span>
                {item.label}
                <small>{bottleDescription(item)}</small>
              </span>
            </button>
          ))}
          {results.length > limit && (
            <button type="button" onClick={() => setLimit(limit + 10)}>
              Show more
            </button>
          )}
        </>
      )}
    </div>
  );
}
