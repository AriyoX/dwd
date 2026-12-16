'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { QuickLogEntry } from './entry-point';
import styles from './quick-log.module.css';

const key = 'dwd.quick-log.suggestion.v1:guest';
let seen = false;

export function QuickLogSuggestion({ afterId }: { afterId: string }) {
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const section = document.getElementById(afterId);
    if (!section || seen || !('IntersectionObserver' in window)) return;
    // Keep the shortcut off the main action and the interactive preview.
    const observer = new IntersectionObserver(([entry]) => {
      const pastPreview = entry && entry.boundingClientRect.bottom <= 0;
      if (!pastPreview) {
        setVisible(false);
        return;
      }
      if (seen) return;
      seen = true;
      try {
        if (localStorage.getItem(key) === 'seen') return;
        localStorage.setItem(key, 'seen');
      } catch {
        // In-memory dismissal still works when storage is unavailable.
      }
      setVisible(true);
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [afterId]);

  useEffect(() => {
    if (!visible || hovered || focused) return;
    const timer = setTimeout(() => setVisible(false), 15000);
    return () => clearTimeout(timer);
  }, [visible, hovered, focused]);

  function dismiss() {
    setVisible(false);
    setFocused(false);
  }

  if (!visible && !focused) return null;
  return (
    <aside
      className={styles['suggestion']}
      aria-label="Quick Log suggestion"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') dismiss();
      }}
    >
      <div onClick={dismiss}>
        <QuickLogEntry label="Log now" />
      </div>
      <button
        className="button button-ghost"
        type="button"
        aria-label="Dismiss Quick Log suggestion"
        onClick={dismiss}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
