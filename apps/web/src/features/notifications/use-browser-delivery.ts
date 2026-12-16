'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserNotificationService } from '@/adapters/notifications.browser';
import { usePwaRuntime } from '@/features/install/pwa-runtime';
import {
  getPushSubscriptionStatusAction,
  registerPushSubscriptionAction,
  removePushSubscriptionAction,
} from './actions';

type DeliveryState = 'loading' | 'off' | 'enabled' | 'allowed' | 'error';

export function useBrowserDelivery() {
  const runtime = usePwaRuntime();
  const [delivery, setDelivery] = useState<DeliveryState>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const publicKey = process.env['NEXT_PUBLIC_DWD_VAPID_PUBLIC_KEY'];
  const requiresInstall = runtime.platform === 'ios' && !runtime.installed;

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const service = new BrowserNotificationService();
      let next: DeliveryState = 'off';
      if (service.permission() === 'granted' && !publicKey) next = 'allowed';
      else if (service.permission() === 'granted' && service.supportsPush()) {
        const subscription = await service.currentSubscription();
        if (subscription) {
          const result = await getPushSubscriptionStatusAction(subscription.endpoint);
          if (!result.ok) throw new Error(result.error);
          next = result.enabled ? 'enabled' : 'off';
        }
      }
      if (mounted.current) {
        setDelivery(next);
        setError(null);
      }
    } catch {
      if (mounted.current) {
        setDelivery('error');
        setError('Notification status could not load. Retry when connected.');
      }
    } finally {
      inFlight.current = false;
    }
  }, [publicKey]);

  useEffect(() => {
    mounted.current = true;
    const sync = () => {
      if (document.visibilityState !== 'hidden') void refresh();
    };
    queueMicrotask(sync);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      mounted.current = false;
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [refresh]);

  async function changeDevice(enabled: boolean) {
    if (inFlight.current) return;
    if (enabled && (requiresInstall || runtime.permission === 'denied')) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const service = new BrowserNotificationService();
      if (!enabled) {
        const subscription = await service.currentSubscription();
        if (subscription) {
          const result = await removePushSubscriptionAction(subscription.endpoint);
          if (!result.ok) throw new Error(result.error);
          await subscription.unsubscribe().catch(() => false);
        }
        runtime.dismissInstall();
        setDelivery('off');
        return;
      }
      const permission =
        runtime.permission === 'granted' ? 'granted' : await runtime.requestPermission();
      if (permission !== 'granted') {
        if (permission === 'default') setError('Choose Allow when your browser asks.');
        return;
      }
      if (!publicKey) {
        setDelivery('allowed');
        return;
      }
      if (!service.supportsPush()) {
        setError(
          'This browser cannot send reminders. Try installing dwd or using another browser.',
        );
        return;
      }
      const subscription = await service.subscribe(publicKey);
      if (!subscription) throw new Error('Browser setup could not finish. Retry when connected.');
      const result = await registerPushSubscriptionAction(subscription);
      if (!result.ok) throw new Error(result.error);
      setDelivery('enabled');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Browser setup could not finish.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const status =
    !runtime.ready || delivery === 'loading'
      ? 'Checking…'
      : requiresInstall
        ? 'Install to enable'
        : runtime.permission === 'denied'
          ? 'Blocked'
          : delivery === 'allowed'
            ? 'While open'
            : !runtime.pushSupported && (publicKey || !runtime.notificationsSupported)
              ? 'Unavailable'
              : delivery === 'enabled'
                ? 'On'
                : delivery === 'error'
                  ? 'Could not check'
                  : 'Off';
  return { status, busy, error, refresh, changeDevice, background: Boolean(publicKey) };
}
