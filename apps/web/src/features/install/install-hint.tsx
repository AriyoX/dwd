'use client';

import { BellRing, Smartphone, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { DeviceControls } from '@/features/notifications/browser-notification-settings';
import { useBrowserDelivery } from '@/features/notifications/use-browser-delivery';
import { useLegacySite } from '@/features/quick-log/move-link';
import { useTour } from '@/features/tour/tour-provider';
import { usePwaRuntime } from './pwa-runtime';
import { InstallOptions } from './install-options';
import styles from './install-hint.module.css';

export function InstallHint() {
  const runtime = usePwaRuntime();
  const tour = useTour();
  const legacy = useLegacySite();
  if (
    !runtime.ready ||
    runtime.installDismissed ||
    legacy ||
    (tour && (!tour.ready || tour.active))
  )
    return null;
  return <SetupHint />;
}

function SetupHint() {
  const runtime = usePwaRuntime();
  const device = useBrowserDelivery();
  const [panel, setPanel] = useState<'notifications' | 'app' | null>(null);
  const notifications = !['On', 'While open', 'Unavailable'].includes(device.status);
  if (!panel && (device.status === 'Checking…' || (!notifications && runtime.installed)))
    return null;

  const title = !notifications
    ? 'Use dwd on your phone'
    : device.status === 'Install to enable'
      ? 'Install dwd for notifications'
      : device.status === 'Blocked'
        ? 'Notifications are blocked'
        : 'Get reminders and check-ins';
  const Icon = notifications ? BellRing : Smartphone;
  return (
    <>
      <aside
        className={`install-hint ${styles['banner']}`}
        aria-label={runtime.installed ? 'Notification setup' : 'Install dwd'}
      >
        <Icon size={21} aria-hidden="true" />
        <div className={styles['actions']}>
          <strong>{title}</strong>
          <button
            type="button"
            className="text-link"
            onClick={() => setPanel(notifications ? 'notifications' : 'app')}
          >
            {notifications
              ? device.status === 'Blocked'
                ? 'How to allow notifications'
                : 'Set up notifications'
              : 'Get the app'}
          </button>
          {notifications && !runtime.installed && device.status !== 'Install to enable' ? (
            <button type="button" className="text-link" onClick={() => setPanel('app')}>
              Get the mobile app
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="button-icon"
          aria-label="Not now"
          title="Remind me tomorrow"
          onClick={() => runtime.dismissInstall()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </aside>
      <Dialog
        open={panel !== null}
        title={panel === 'app' ? 'dwd on your phone' : 'Set up notifications'}
        onClose={() => {
          setPanel(null);
          runtime.dismissInstall();
        }}
      >
        {panel === 'notifications' ? (
          <DeviceControls device={device} expanded />
        ) : (
          <InstallOptions />
        )}
        <Link
          className="text-link"
          href="/account#notifications"
          onClick={() => runtime.dismissInstall()}
        >
          Reminder settings & inbox
        </Link>
      </Dialog>
    </>
  );
}
