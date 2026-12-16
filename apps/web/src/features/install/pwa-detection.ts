import type { InstallationState, PwaRuntimeState } from './pwa-runtime';

export const INSTALL_DISMISSAL_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function detectPlatform(
  userAgent: string,
  maxTouchPoints: number,
): PwaRuntimeState['platform'] {
  const ios =
    /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (ios) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  if (/Windows|Macintosh|Linux/.test(userAgent)) return 'desktop';
  return 'other';
}

export function isInstalledPwa(
  displayModeStandalone: boolean,
  navigatorStandalone = false,
): boolean {
  return displayModeStandalone || navigatorStandalone;
}

export function notificationPermissionState(
  supported: boolean,
  permission: NotificationPermission | undefined,
): 'granted' | 'denied' | 'default' | 'unsupported' {
  return supported && permission ? permission : 'unsupported';
}

export function resolveInstallationState(
  installed: boolean,
  hasInstallPrompt: boolean,
  platform: PwaRuntimeState['platform'],
): InstallationState {
  if (installed) return 'installed';
  if (hasInstallPrompt) return 'installable';
  return platform === 'ios' || platform === 'android' || platform === 'desktop'
    ? 'manual'
    : 'unavailable';
}

export function activeInstallDismissal(storedAt: number, now: number): number | null {
  return Number.isFinite(storedAt) &&
    storedAt > 0 &&
    now >= storedAt &&
    now - storedAt < INSTALL_DISMISSAL_COOLDOWN_MS
    ? storedAt
    : null;
}

export function installSteps(platform: PwaRuntimeState['platform']) {
  switch (platform) {
    case 'ios':
      return [
        'In Safari, tap Share, then Add to Home Screen.',
        'Turn on Open as Web App if shown, then tap Add.',
        'Open dwd from your Home Screen.',
      ];
    case 'android':
      return [
        'In Chrome, open the ⋮ menu and tap Add to Home screen.',
        'Choose Install and open dwd from the new icon.',
      ];
    default:
      return [
        'In Chrome or Edge, use the install icon in the address bar. In Safari on Mac, choose File → Add to Dock.',
        'Open dwd from the new icon.',
      ];
  }
}

export function unblockSteps(platform: PwaRuntimeState['platform']) {
  if (platform === 'ios')
    return 'Open Settings → Notifications → dwd and turn on Allow Notifications.';
  if (platform === 'android')
    return 'In Chrome, tap the site controls beside the address → Permissions → Notifications → Allow. Reload dwd and enable reminders.';
  return 'Open site settings beside the address bar. Set Notifications to Allow, then reload dwd. In Safari on Mac, use Settings → Websites → Notifications.';
}
