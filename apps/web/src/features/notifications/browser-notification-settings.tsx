'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { InstallOptions } from '@/features/install/install-options';
import { unblockSteps } from '@/features/install/pwa-detection';
import { usePwaRuntime } from '@/features/install/pwa-runtime';
import { useBrowserDelivery } from './use-browser-delivery';

export function BrowserNotificationSettings() {
  const device = useBrowserDelivery();
  return <DeviceControls device={device} />;
}

export function DeviceControls({
  device,
  expanded = false,
}: {
  device: ReturnType<typeof useBrowserDelivery>;
  expanded?: boolean;
}) {
  const runtime = usePwaRuntime();
  const [testResult, setTestResult] = useState('');
  const { status, busy, error, changeDevice, refresh } = device;
  return (
    <section
      className="notification-device stack"
      aria-label="Reminder setup"
      data-tour="reminders"
    >
      <div className="reminder-device-heading">
        <h3>Notifications on this device</h3>
        <span className={`pill${status === 'On' ? ' pill-on' : ''}`} role="status">
          {status}
        </span>
      </div>
      {status === 'Install to enable' ? (
        <InstallOptions forNotifications />
      ) : status === 'On' ? (
        <>
          <div className="notification-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                setTestResult(
                  (await runtime.sendTest())
                    ? 'Test notification sent on this device.'
                    : 'Check notification permissions in your device settings and try again.',
                );
              }}
            >
              Test notification
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setTestResult('');
                void changeDevice(false);
              }}
            >
              Turn off on this device
            </Button>
          </div>
          {testResult ? (
            <p className="small" role="status">
              {testResult}
            </p>
          ) : null}
        </>
      ) : status === 'Blocked' ? (
        <p className="small">{unblockSteps(runtime.platform)}</p>
      ) : status === 'Unavailable' ? (
        <p className="small">
          This browser doesn’t support notifications. Try Chrome, Edge or Safari, or use the mobile
          app.
        </p>
      ) : status === 'Could not check' ? (
        <Button type="button" variant="secondary" onClick={() => void refresh()}>
          Try again
        </Button>
      ) : status === 'While open' ? (
        <p className="small">Background delivery is unavailable. Keep dwd open for updates.</p>
      ) : status === 'Off' ? (
        <>
          <p className="small">
            {runtime.permission === 'granted'
              ? 'Finish setting up reminders for this account.'
              : device.background
                ? 'Choose Allow when your browser asks to get check-ins and reminders, even when dwd is closed.'
                : 'Choose Allow to get updates while dwd is open.'}
          </p>
          <Button type="button" disabled={busy} onClick={() => void changeDevice(true)}>
            {busy ? 'Enabling…' : 'Enable reminders'}
          </Button>
        </>
      ) : null}
      {error ? (
        <p className="error-box" role="alert">
          {error}
        </p>
      ) : null}
      {!runtime.installed && status !== 'Install to enable' && status !== 'Checking…' ? (
        expanded ? (
          <InstallOptions />
        ) : (
          <details className="install-help">
            <summary className="text-link">Mobile app & installation</summary>
            <InstallOptions />
          </details>
        )
      ) : null}
    </section>
  );
}
