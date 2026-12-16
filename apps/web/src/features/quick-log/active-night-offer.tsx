'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { quickNightOffer } from '@dwd/core';
import { getActiveNights } from '@dwd/data';
import { Button } from '@/components/ui/button';
import { useBrowserQuickLog } from './provider';
import styles from './quick-log.module.css';

export function ActiveNightOffer({
  onReview,
  disabled,
}: {
  onReview: (id?: string) => void;
  disabled: boolean;
}) {
  const { client, session } = useBrowserQuickLog();
  const [offer, setOffer] = useState<ReturnType<typeof quickNightOffer>>(null);
  const [dismissed, setDismissed] = useState('');
  useEffect(() => {
    if (!client || !session) return;
    let current = true;
    let loading = false;
    const check = async () => {
      if (!navigator.onLine || document.hidden || loading) return;
      loading = true;
      try {
        const nights = await getActiveNights(client);
        if (current) setOffer(quickNightOffer(nights));
      } catch {
        // Local logging stays available without the network.
        if (current) setOffer(null);
      } finally {
        loading = false;
      }
    };
    void check();
    const timer = window.setInterval(check, 45000);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [client, session]);
  if (!offer || offer.key === dismissed) return null;
  return (
    <aside className={styles['offer']} aria-label="Active night">
      <strong>{offer.title}</strong>
      <div className="row">
        <Button type="button" disabled={disabled} onClick={() => onReview(offer.nightId)}>
          {offer.action} <ArrowUpRight size={18} aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" onClick={() => setDismissed(offer.key)}>
          Not now
        </Button>
      </div>
    </aside>
  );
}
