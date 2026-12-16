'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { quickScope, quickSessionForNight, quickTransferSource } from '@dwd/core';
import { browserQuickStore } from './local';

export function QuickNightReturnLink({
  accountId,
  nightId,
  memberId,
}: {
  accountId: string;
  nightId: string;
  memberId: string;
}) {
  const [link, setLink] = useState<{ href: string; label: string } | null>(null);
  useEffect(() => {
    const own = browserQuickStore(quickScope(accountId));
    const guest = browserQuickStore('guest');
    function update() {
      const session = quickSessionForNight(
        [
          ...own.getSnapshot().record.sessions,
          ...guest
            .getSnapshot()
            .record.sessions.filter((item) => !item.claimedBy || item.claimedBy === accountId),
        ],
        nightId,
        memberId,
      );
      const candidate = quickTransferSource(
        [own.getSnapshot(), guest.getSnapshot()].filter((s) => !s.blocked).map((s) => s.record),
        accountId,
        nightId,
        Date.now(),
      );
      const source = candidate ?? session;
      if (!source) {
        setLink(null);
        return;
      }
      const query = `scope=${source.scope === 'guest' ? 'guest' : 'account'}&sessionId=${source.id}`;
      setLink(
        candidate
          ? {
              href: `/quick-log/add?${query}&nightId=${nightId}`,
              label: 'Add entries from Quick Log',
            }
          : { href: `/quick-log?${query}`, label: 'Back to Quick Log' },
      );
    }
    queueMicrotask(update);
    const offOwn = own.subscribe(update);
    const offGuest = guest.subscribe(update);
    return () => {
      offOwn();
      offGuest();
    };
  }, [accountId, nightId, memberId]);
  return link ? (
    <Link replace className="button button-ghost" href={link.href}>
      {link.label}
    </Link>
  ) : null;
}
