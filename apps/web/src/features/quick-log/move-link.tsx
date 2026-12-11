'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import { legacySiteOrigins } from '@/lib/site-url';

const subscribe = () => () => undefined;
const legacyOrigin = () => legacySiteOrigins.includes(window.location.origin);
const serverSnapshot = () => false;

export function useLegacySite() {
  return useSyncExternalStore(subscribe, legacyOrigin, serverSnapshot);
}

export function MoveLogsLink() {
  const legacy = useLegacySite();
  const pathname = usePathname();
  return legacy && pathname !== '/quick-log/move' ? (
    <Link href="/quick-log/move" prefetch={false}>
      Move to dwd.ug
    </Link>
  ) : null;
}
