'use client';
import { useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { createAdDismissal } from '@dwd/contracts';
import { TonightBanners } from '@/features/ads/tonight-banners';
import styles from './quick-log.module.css';

const dismissal = createAdDismissal();

export function QuickLogAds() {
  const hidden = useSyncExternalStore(dismissal.subscribe, dismissal.isHidden, () => false);
  if (hidden) return null;
  return (
    <div className={styles['adDock']}>
      <TonightBanners compact />
      <button
        type="button"
        className={styles['adClose']}
        aria-label="Hide ads for 7 minutes"
        title="Hide ads for 7 minutes"
        onClick={dismissal.dismiss}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
