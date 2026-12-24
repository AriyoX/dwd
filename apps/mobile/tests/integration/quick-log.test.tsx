/* eslint-disable @typescript-eslint/no-deprecated, @typescript-eslint/no-non-null-assertion -- The mounted fixture creates every asserted screen and button. */
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useEffect, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lightTheme, quickScope } from '@dwd/core';
import QuickLogScreen from '../../app/quick-log';
import QuickHistoryScreen from '../../app/quick-history';
import QuickTransferScreen from '../../app/quick-transfer';
import StartTonightScreen from '../../app/start-tonight';
import QuickBenefitsScreen from '../../app/quick-benefits';
import { QuickLogSuggestion } from '@/components/quick-log-suggestion';
import { QuickSyncProvider } from '@/providers/quick-sync-provider';
import { nativeQuickOffer, nativeQuickStore } from '@/lib/quick-log';

const runtime = vi.hoisted(() => ({
  values: new Map<string, string>(),
  params: {} as { scope?: string; sessionId?: string; next?: string; activityFinish?: string },
  account: null as null | { user: { id: string } },
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    canGoBack: (): boolean => false,
    back: vi.fn(),
    setParams: vi.fn((params: { scope: string }) => {
      runtime.params = { ...runtime.params, ...params };
    }),
  },
  haptic: vi.fn(),
  announce: vi.fn(),
  alert:
    vi.fn<
      (title: string, message: string, buttons: { text: string; onPress?: () => void }[]) => void
    >(),
  completeIntroduction: vi.fn(),
  uuid: 0,
  failWrites: false,
  nights: [] as { id: string; title: string; status: string }[],
  getNights: vi.fn(() => Promise.resolve([])),
  getSnapshot: vi.fn(),
  remember: vi.fn(),
  saveSession: vi.fn((_client: unknown, session: unknown) => Promise.resolve(session)),
}));
vi.mock('@/hooks/use-account-query', () => ({
  useAccountQuery: () => ({ data: runtime.nights, refresh: runtime.getNights }),
}));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => runtime.params,
  useFocusEffect: vi.fn(),
  useRouter: () => runtime.router,
}));
vi.mock('react-native', () => ({
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1, scale: 3 }),
  AccessibilityInfo: {
    announceForAccessibility: runtime.announce,
    isScreenReaderEnabled: () => Promise.resolve(false),
  },
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
  Alert: { alert: runtime.alert },
}));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
vi.mock('expo-sqlite/localStorage/install', () => ({}));
vi.mock('expo-sqlite/kv-store', () => ({
  Storage: {
    getItemSync: (key: string) => runtime.values.get(key) ?? null,
    setItemSync: (key: string, value: string | ((prev: string | null) => string)) => {
      if (runtime.failWrites) throw new Error('Storage full');
      runtime.values.set(
        key,
        typeof value === 'function' ? value(runtime.values.get(key) ?? null) : value,
      );
    },
  },
}));
vi.mock('expo-crypto', () => ({
  randomUUID: () => 'bd200000-0000-4000-8000-' + (++runtime.uuid).toString().padStart(12, '0'),
}));
vi.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: runtime.haptic,
}));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('@dwd/data', () => ({
  getActiveNights: runtime.getNights,
  getNightSnapshot: runtime.getSnapshot,
  importQuickLogs: vi.fn(),
  saveQuickSession: runtime.saveSession,
  getQuickSessions: () => Promise.resolve([]),
}));
vi.mock('@/providers/connectivity-provider', () => ({ useConnectivity: () => ({ online: true }) }));
vi.mock('@/providers/onboarding-provider', () => ({
  useOnboarding: () => ({ complete: runtime.completeIntroduction }),
}));
vi.mock('@/lib/auth-state', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  authHandoff: () => ({ remember: runtime.remember }),
}));
const client = {};
vi.mock('@/providers/supabase-provider', () => ({
  useSupabase: () => {
    const account = runtime.account;
    const session = useMemo(
      () => (account ? { ...account, user: { ...account.user, user_metadata: {} } } : null),
      [account],
    );
    return { client, session, status: account ? 'signed-in' : 'signed-out' };
  },
}));
vi.mock('@/providers/theme-provider', () => ({
  useTheme: () => ({ colors: lightTheme, typography: { heading: {}, sectionTitle: {}, body: {} } }),
}));
vi.mock('@/components/tonight-banners', () => ({ TonightBanners: () => <aside>Ads</aside> }));
vi.mock('@/components/primary-button', () => ({
  Action: ({ children, ...props }: { children: React.ReactNode }) => (
    <button {...props}>{children}</button>
  ),
  PrimaryButton: (props: { label: string; onPress: () => void; disabled?: boolean }) => (
    <button {...props}>{props.label}</button>
  ),
}));
vi.mock('@/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  Panel: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  Notice: ({ message }: { message: string }) => <p>{message}</p>,
  ScreenHeading: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@/components/choice', () => ({
  Choice: (props: { label: string; onPress: () => void }) => (
    <button {...props}>{props.label}</button>
  ),
}));
vi.mock('@/components/auth-chrome', () => ({
  LegalLinks: () => <footer>For adults 18+ · Terms · Privacy</footer>,
}));
let root: ReactTestRenderer | null = null;
async function render() {
  await act(() => {
    root = create(<QuickLogScreen />);
  });
}
function button(label: string) {
  return root!.root.findAllByType('button').find((item) => item.props['label'] === label);
}
async function press(label: string) {
  await act(() => {
    const action = button(label)!.props['onPress'] as () => void;
    action();
  });
}
function content() {
  return JSON.stringify(root!.toJSON());
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.params = {};
  runtime.account = null;
  runtime.nights = [];
  runtime.failWrites = false;
  runtime.router.push.mockClear();
  runtime.getNights.mockClear();
  runtime.getSnapshot.mockClear();
  runtime.remember.mockClear();
  runtime.saveSession.mockClear();
  runtime.haptic.mockClear();
  runtime.announce.mockClear();
  runtime.alert.mockClear();
  const guest = nativeQuickStore('guest');
  for (const session of guest.getSnapshot().record.sessions) guest.deleteSession(session.id);
});
afterEach(async () => {
  await act(() => root?.unmount());
  root = null;
  vi.mocked(useFocusEffect).mockReset();
  vi.useRealTimers();
});
describe('native public Quick Log', () => {
  it('finishes the selected Quick Log only after the Live Activity confirmation', async () => {
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    store.log('drink');
    const session = store.session()!;
    runtime.params.activityFinish = session.id;
    vi.mocked(useFocusEffect).mockImplementation(useEffect);
    await render();
    expect(store.session()?.state).toBe('active');
    const [title, , buttons] = runtime.alert.mock.calls[0]!;
    expect(title).toBe('Finish this session?');
    await act(() => buttons.find((choice) => choice.text === 'Finish session')?.onPress?.());
    expect(store.session(session.id)?.state).toBe('finished');
  });
  it('offers a planned night at one hour and keeps the exact source through setup', async () => {
    vi.useFakeTimers();
    const userId = 'bd100000-0000-4000-8000-000000000083';
    runtime.account = { user: { id: userId } };
    const store = nativeQuickStore(quickScope(userId));
    store.acknowledgeEligibility();
    store.log('shot');
    store.log('chaser');
    const source = store.session();
    await render();
    await act(() => {
      vi.advanceTimersByTime(3_599_999);
    });
    expect(button('Switch')).toBeUndefined();
    await act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(content()).toContain('share photo memories');
    expect(button('Add a photo')).toBeUndefined();
    await press('Switch');
    expect(runtime.router.push).toHaveBeenCalledWith('/night/new');
    expect(nativeQuickOffer(userId, 'create')).toEqual({
      scope: quickScope(userId),
      sessionId: source?.id,
    });
    expect(store.session()).toEqual(source);
  });
  it('remembers Keep Quick Log for this session and carries a new guest session through sign-in', async () => {
    vi.useFakeTimers();
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    store.log('drink');
    await render();
    await act(() => {
      vi.advanceTimersByTime(3_600_000);
    });
    await press('Keep Quick Log');
    await act(() => root?.unmount());
    await render();
    expect(button('Sign in to switch')).toBeUndefined();
    await act(() => {
      store.startNew();
      store.log('chaser');
      vi.advanceTimersByTime(3_600_000);
    });
    await press('Sign in to switch');
    expect(runtime.remember).toHaveBeenCalledWith(
      `/quick-transfer?scope=guest&sessionId=${store.session()?.id}`,
    );
    expect(runtime.router.push).toHaveBeenCalledWith('/auth/sign-in');
  });
  it('pops the previous route when Quick Log was opened from another screen', async () => {
    const canGoBack = vi.spyOn(runtime.router, 'canGoBack').mockReturnValueOnce(true);
    await render();
    await press('Back');
    expect(runtime.router.back).toHaveBeenCalled();
    canGoBack.mockRestore();
  });
  it('takes signed-out guests back to Welcome and retains their logs', async () => {
    nativeQuickStore('guest').acknowledgeEligibility();
    await render();
    await press('Log one drink');
    await press('Back');
    expect(runtime.router.replace).toHaveBeenLastCalledWith('/welcome');
    expect(runtime.completeIntroduction).toHaveBeenCalled();
    expect(nativeQuickStore('guest').session()?.entries).toHaveLength(1);
  });
  it('dismisses the Quick Log suggestion and keeps it dismissed after remounting', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    await act(() => {
      root = create(<QuickLogSuggestion />);
    });
    expect(button('Dismiss Quick Log suggestion')).toBeDefined();
    await press('Dismiss Quick Log suggestion');
    expect(button('Dismiss Quick Log suggestion')).toBeUndefined();
    await act(() => root?.unmount());
    await act(() => {
      root = create(<QuickLogSuggestion />);
    });
    expect(button('Dismiss Quick Log suggestion')).toBeUndefined();
    expect(values.get('dwd.quick-log.suggestion.v1:guest')).toBe('seen');
    await press('Log now');
    expect(runtime.router.push).toHaveBeenLastCalledWith('/quick-log?scope=guest');
    vi.unstubAllGlobals();
  });
  it('keeps a direct shortcut and totals on Tonight only for active sessions', async () => {
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    await act(() => {
      root = create(<QuickLogSuggestion resumeOnly />);
    });
    expect(button('Log now')).toBeUndefined();
    await act(() => {
      store.log('drink');
    });
    const resume = 'Resume Quick Log, 1 drink · 0 chasers';
    expect(button('Dismiss Quick Log suggestion')).toBeUndefined();
    await press(resume);
    expect(runtime.router.push).toHaveBeenLastCalledWith('/quick-log?scope=guest');
    await act(() => {
      store.finish(store.session()!.id);
    });
    expect(button(resume)).toBeUndefined();
  });
  it.each([false, true])('keeps transferred sessions in history (partial: %s)', async (partial) => {
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    const { sessionId } = store.log('drink');
    const accountId = 'bd100000-0000-4000-8000-000000000077';
    const nightId = 'bd300000-0000-4000-8000-000000000077';
    const memberId = 'bd400000-0000-4000-8000-000000000077';
    const operation = store.prepareTransfer(sessionId, accountId, nightId, memberId);
    if (partial) store.log('chaser');
    store.confirmTransfer(operation.id, {
      operationId: operation.id,
      accountId,
      nightId,
      memberId,
      entries: operation.entries.map((entry) => ({
        sourceEntryId: entry.id,
        destinationEntryId: 'bd500000-0000-4000-8000-000000000077',
        revision: entry.revision,
      })),
    });
    await act(() => {
      root = create(<QuickHistoryScreen />);
    });
    expect(content()).toContain('Added to a night');
    expect(content()).toContain(partial ? '1 drink · 1 chaser' : '1 drink · 0 chasers');
    expect(content()).toContain(
      partial ? '1 entry still to add.' : 'View current totals in the night.',
    );
    await press('Open night');
    expect(runtime.router.push).toHaveBeenCalledWith(`/night/${nightId}`);
    await press('Open session');
    expect(runtime.router.push).toHaveBeenCalledWith({
      pathname: '/quick-log',
      params: { scope: 'guest', sessionId },
    });
  });
  it('updates Undo when the mounted store receives a recovered action', async () => {
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    await render();
    await act(() => {
      store.log('chaser');
    });
    expect(button('Undo last action')!.props['disabled']).toBe(false);
    await press('Undo last action');
    expect(content()).toContain('0 drinks · 0 chasers');
  });
  it('offers a joined night after a shot and opens review without transferring', async () => {
    const userId = 'bd100000-0000-4000-8000-000000000096';
    const nightId = 'bd100000-0000-4000-8000-000000000097';
    runtime.account = { user: { id: userId } };
    runtime.nights = [{ id: nightId, title: 'Friday', status: 'active' }];
    const store = nativeQuickStore(quickScope(userId));
    store.acknowledgeEligibility();
    await render();
    expect(button('Review logs')).toBeUndefined();
    await press('Log a shot');
    expect(content()).toContain('Add your logs to Friday?');
    await press('Review logs');
    expect(runtime.router.push).toHaveBeenCalledWith({
      pathname: '/quick-transfer',
      params: { scope: 'account', sessionId: store.session()?.id, nightId },
    });
    expect(store.session()?.entries[0]?.destination).toBeFalsy();
  });
  it('closes session options after logging a shot and explains empty activity', async () => {
    nativeQuickStore('guest').acknowledgeEligibility();
    await render();
    await press('Recent activity');
    expect(content()).toContain('No entries yet.');
    await press('Session options');
    await press('Log a shot');
    expect(content()).toContain('Includes 1 shot');
    expect(button('Finish and start new')).toBeUndefined();
    expect(content()).toContain('1 drink · 0 chasers');
  });
  it('keeps unsaved guest entries in the logger before starting an authentication handoff', async () => {
    nativeQuickStore('guest').acknowledgeEligibility();
    await render();
    runtime.failWrites = true;
    await press('Log one drink');
    await press('Sign in / Create account');
    expect(runtime.router.push).not.toHaveBeenCalled();
    expect(content()).toContain('1 drink · 0 chasers');
    expect(content()).toContain('Save your logs on this device before signing in');
    runtime.failWrites = false;
    await press('Retry saving');
    await press('Sign in / Create account');
    expect(runtime.router.push).toHaveBeenCalled();
  });
  it('offers Quick Log or the existing planned setup from the native Start Tonight sheet', async () => {
    await act(() => {
      root = create(<StartTonightScreen />);
    });
    await press('Quick Log');
    expect(runtime.router.replace).toHaveBeenLastCalledWith('/quick-log?scope=account');
    await press('Plan a Night');
    expect(runtime.router.replace).toHaveBeenLastCalledWith('/night/new');
  });
  it('discovers account benefits without losing the session or sign-in destination', async () => {
    nativeQuickStore('guest').acknowledgeEligibility();
    await render();
    await press('Log one drink');
    const id = nativeQuickStore('guest').session()?.id;
    await press('Sign in / Create account');
    expect(runtime.router.push).toHaveBeenLastCalledWith({
      pathname: '/quick-benefits',
      params: { next: `/quick-log?scope=account&sessionId=${id}` },
    });
    runtime.params = { next: `/quick-log?scope=account&sessionId=${id}` };
    await act(() => root?.update(<QuickBenefitsScreen />));
    expect(content()).toContain('Photo memories');
    await press('Keep logging as a guest');
    expect(nativeQuickStore('guest').session()?.entries).toHaveLength(1);
    await press('Sign in');
    expect(runtime.remember).toHaveBeenCalledWith(runtime.params.next);
    expect(runtime.router.replace).toHaveBeenLastCalledWith('/auth/sign-in');
  });
  it('automatically associates guest entries on sign-in through the native provider and preserves the current logger', async () => {
    nativeQuickStore('guest').acknowledgeEligibility();
    await act(() => {
      root = create(
        <QuickSyncProvider>
          <QuickLogScreen />
        </QuickSyncProvider>,
      );
    });
    await press('Log one drink');
    await press('Chaser');
    const id = nativeQuickStore('guest').session()?.id;
    runtime.account = { user: { id: 'bd100000-0000-4000-8000-000000000077' } };
    await act(() => {
      root?.update(
        <QuickSyncProvider>
          <QuickLogScreen />
        </QuickSyncProvider>,
      );
    });
    expect(content()).toContain('1 drink · 1 chaser');
    expect(nativeQuickStore(`account:${runtime.account.user.id}`).session()?.id).toBe(id);
    expect(runtime.saveSession).toHaveBeenCalledOnce();
    await press('Undo last action');
    expect(content()).toContain('1 drink · 0 chasers');
  });
  it('keeps drink and chaser actions independent, with corrections, Undo and finish on both', async () => {
    nativeQuickStore('guest').acknowledgeEligibility();
    await render();
    await press('Chaser');
    expect(content()).toContain('0 drinks · 1 chaser');
    await press('Log one drink');
    await press('Recent activity');
    await press('Change to Chaser');
    expect(content()).toContain('0 drinks · 2 chasers');
    await press('Undo last action');
    expect(content()).toContain('1 drink · 1 chaser');
    await press('Finish session');
    expect(button('Log one drink')!.props['disabled']).toBe(true);
    expect(button('Chaser')!.props['disabled']).toBe(true);
  });
  it('returns a signed-in direct entry to Tonight instead of Welcome', async () => {
    runtime.account = { user: { id: 'bd100000-0000-4000-8000-000000000080' } };
    await render();
    await press('Back');
    expect(runtime.router.replace).toHaveBeenLastCalledWith('/');
  });
  it('stays on transfer when saving the sign-in handoff fails', async () => {
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    store.log('drink');
    await act(() => {
      root = create(<QuickTransferScreen />);
    });
    runtime.failWrites = true;
    await press('Sign in to add logs');
    expect(runtime.router.push).not.toHaveBeenCalled();
    expect(content()).toContain('Retry saving before continuing');
    runtime.failWrites = false;
    await press('Retry saving');
    await press('Sign in to add logs');
    expect(runtime.router.replace).toHaveBeenCalledWith('/auth/sign-in');
  });
  it('requires a saved handoff before creating or joining a night', async () => {
    runtime.account = { user: { id: 'bd100000-0000-4000-8000-000000000099' } };
    runtime.params = { scope: 'guest' };
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    store.log('drink');
    await act(() => {
      root = create(<QuickTransferScreen />);
    });
    runtime.failWrites = true;
    await press('Create a night');
    await press('Join with an invite link');
    expect(runtime.router.push).not.toHaveBeenCalled();
    expect(content()).toContain('Retry saving before continuing');
    runtime.failWrites = false;
    await press('Retry saving');
    await press('Create a night');
    expect(runtime.router.replace).toHaveBeenCalledWith('/night/new');
  });
  it('does not load a destination saved for a different quick session', async () => {
    const accountId = 'bd100000-0000-4000-8000-000000000098';
    runtime.account = { user: { id: accountId } };
    const store = nativeQuickStore('guest');
    store.acknowledgeEligibility();
    const old = store.log('drink');
    store.setIntent({
      sessionId: old.sessionId,
      accountId,
      nightId: 'bd300000-0000-4000-8000-000000000001',
      destination: 'choose',
    });
    store.startNew();
    const current = store.log('chaser');
    runtime.params = { scope: 'guest', sessionId: current.sessionId };
    await act(() => {
      root = create(<QuickTransferScreen />);
    });
    expect(runtime.getNights).toHaveBeenCalled();
    expect(runtime.getSnapshot).not.toHaveBeenCalled();
    expect(content()).toContain('0 drinks · 1 chaser');
  });
  it('keeps guest counts selected when authentication restores after the first tap', async () => {
    await render();
    if (button('I am 18 or older and meet the local legal drinking age.'))
      await press('I am 18 or older and meet the local legal drinking age.');
    await press('Log one drink');
    runtime.account = { user: { id: 'bd100000-0000-4000-8000-000000000009' } };
    await act(() => root?.update(<QuickLogScreen />));
    expect(content()).toContain('1 drink · 0 chasers');
    await press('Chaser');
    expect(content()).toContain('1 drink · 1 chaser');
  });
  it('keeps an explicit guest creation intent separate from an existing account session', () => {
    const accountId = 'bd100000-0000-4000-8000-000000000003';
    const own = nativeQuickStore(`account:${accountId}`);
    own.acknowledgeEligibility();
    own.log('chaser');
    const guest = nativeQuickStore('guest');
    guest.acknowledgeEligibility();
    guest.log('drink');
    const id = guest.session()!.id;
    guest.setIntent({ sessionId: id, accountId, nightId: null, destination: 'create' });
    expect(nativeQuickOffer(accountId, 'create')).toEqual({ scope: 'guest', sessionId: id });
    expect(nativeQuickOffer(accountId, 'invite')).toBeNull();
    const destination = 'bd300000-0000-4000-8000-000000000001';
    guest.setIntent({ sessionId: id, accountId, nightId: destination, destination: 'choose' });
    expect(nativeQuickOffer(accountId, 'create', destination)).toEqual({
      scope: 'guest',
      sessionId: id,
    });
  });
  it('logs distinct rapid taps before any account exists, announces feedback and persists across remount', async () => {
    await render();
    if (button('I am 18 or older and meet the local legal drinking age.'))
      await press('I am 18 or older and meet the local legal drinking age.');
    await act(() => {
      for (let i = 0; i < 2; i++) {
        (button('Log one drink')!.props['onPress'] as () => void)();
      }
    });
    expect(button('Log one drink')).toBeDefined();
    expect(content()).toContain('2 drinks · 0 chasers');
    await press('Chaser');
    expect(content()).toContain('2 drinks · 1 chaser');
    expect(runtime.announce).toHaveBeenLastCalledWith('Chaser logged. 2 drinks · 1 chaser');
    expect(runtime.haptic).not.toHaveBeenCalled();
    await press('Undo last action');
    expect(content()).toContain('2 drinks · 0 chasers');
    await act(() => root?.unmount());
    await render();
    expect(content()).toContain('2 drinks · 0 chasers');
    expect(content()).not.toContain('Saved on this device');
    expect(content()).not.toContain('Counts only');
    expect(nativeQuickStore('guest').getSnapshot().saved).toBe(true);
    expect(button('Past quick sessions')).toBeUndefined();
    await press('Session options');
    expect(button('Past quick sessions')).toBeDefined();
  });
  it('switches to an empty account scope and resumes preserved guest logs after sign-out', async () => {
    await render();
    if (button('I am 18 or older and meet the local legal drinking age.'))
      await press('I am 18 or older and meet the local legal drinking age.');
    await press('Log one drink');
    await press('Log one drink');
    runtime.account = { user: { id: 'bd100000-0000-4000-8000-000000000001' } };
    runtime.params = { scope: 'account' };
    await act(() => root?.update(<QuickLogScreen />));
    expect(content()).toContain('0 drinks · 0 chasers');
    await press('I am 18 or older and meet the local legal drinking age.');
    await press('Chaser');
    runtime.account = null;
    await act(() => root?.update(<QuickLogScreen />));
    expect(content()).toContain('2 drinks · 0 chasers');
    expect(content()).not.toContain('0 drinks · 1 chaser');
    runtime.account = { user: { id: 'bd100000-0000-4000-8000-000000000002' } };
    await act(() => root?.update(<QuickLogScreen />));
    expect(content()).toContain('0 drinks · 0 chasers');
  });
});
