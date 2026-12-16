export type Placement = 'top' | 'bottom' | 'left' | 'right' | 'auto';
export interface TourScreen {
  route: string;
  target: string;
  description: string;
}
export interface TourStep extends TourScreen {
  id: string;
  title: string;
  placement: Placement;
  sample?: 'night' | 'history';
  interactive?: boolean;
  onTargetClick?: string;
  follow?: TourScreen;
}

export const tourSteps: readonly TourStep[] = [
  {
    id: 'start',
    route: '/home?tour=start',
    target: 'start',
    title: 'Start Tonight',
    description:
      'Choose Quick Log to keep count or Plan a Night for drinks, friends and an end time. Tap Start Tonight to practice.',
    placement: 'right',
    interactive: true,
    onTargetClick: 'log',
  },
  {
    id: 'join',
    route: '/home?tour=join',
    target: 'join',
    title: 'Join a night',
    description:
      'Join with a link or code. If you used Quick Log, review your entries before adding them.',
    placement: 'left',
    interactive: true,
  },
  {
    id: 'log',
    route: '/night/tour?tour=log',
    target: 'log-drink',
    title: 'Log a drink',
    description: 'Tap the circle to add a beer. Practice entries stay out of your history.',
    placement: 'bottom',
    sample: 'night',
    interactive: true,
  },
  {
    id: 'choices',
    route: '/night/tour?tour=choices',
    target: 'drink-options',
    title: 'Chaser and Undo',
    description:
      'Chaser adds water or soda. Undo reverses a tap. Choose another drink to log something else or edit your plan.',
    placement: 'top',
    sample: 'night',
    interactive: true,
  },
  {
    id: 'bottles',
    route: '/night/tour?tour=bottles',
    target: 'shared-bottles',
    title: 'Share a bottle',
    description:
      'Choose who shares the bottle. Each person sets their own plan and logs pours from the same bottle.',
    placement: 'top',
    sample: 'night',
    interactive: true,
  },
  {
    id: 'group',
    route: '/night/tour?view=group&tour=group',
    target: 'group-card',
    title: 'Group plans',
    description:
      'Hosts can log for everyone. Let a friend log for you in Group. Revoke access here at any time.',
    placement: 'bottom',
    sample: 'night',
  },
  {
    id: 'help',
    route: '/night/tour?tour=help',
    target: 'help',
    title: 'Get help',
    description: 'Open emergency guidance here. Calls are disabled during practice.',
    placement: 'top',
    sample: 'night',
    interactive: true,
  },
  {
    id: 'history',
    route: '/history?tour=history',
    target: 'history-entry',
    title: 'Night history',
    description: 'Open a finished night to see your entries. Try the practice night.',
    placement: 'bottom',
    sample: 'history',
    interactive: true,
    follow: {
      route: '/night/tour/summary?tour=history',
      target: 'history-summary',
      description: 'Your recap shows the drinks and chasers you logged.',
    },
  },
  {
    id: 'photos',
    route: '/night/tour?tour=photos',
    target: 'night-photos',
    title: 'Add photos',
    description:
      'Planned nights invite you to share photos during the night. Practice photos stay on this device and aren’t saved.',
    placement: 'bottom',
    sample: 'night',
    interactive: true,
  },
  {
    id: 'reminders',
    route: '/account?tour=reminders#notifications',
    target: 'reminders',
    title: 'Reminder settings',
    description:
      'Choose a daily Quick Log check-in or reminders during a night. Install dwd first if prompted.',
    placement: 'top',
    interactive: true,
  },
];

export function stepAtLocation(path: string, search: string): number {
  const query = new URLSearchParams(search);
  const id = query.get('tour');
  return tourSteps.findIndex(
    (step) =>
      step.id === id &&
      [step.route, step.follow?.route].some((route) => {
        if (!route) return false;
        const expected = new URL(route, 'https://tour.invalid');
        return (
          expected.pathname === path && expected.searchParams.get('view') === query.get('view')
        );
      }),
  );
}

// Only these screens derive tour options entirely from client-side search params.
// History's query changes its server-rendered data source, so it must still navigate.
export function canChangeTourInPlace(pathname: string, route: string): boolean {
  return (
    (pathname === '/home' || pathname === '/night/tour') &&
    new URL(route, 'https://tour.invalid').pathname === pathname
  );
}

export function normalReturnPath(path: string): string {
  try {
    const url = new URL(path, 'https://tour.invalid');
    if (
      url.origin !== 'https://tour.invalid' ||
      !path.startsWith('/') ||
      path.startsWith('//') ||
      path.includes('\\')
    )
      return '/home';
    if (url.pathname.startsWith('/night/tour') || url.searchParams.has('tour')) return '/home';
    if (!/^\/(home|account|history|feedback|night)(\/|$)/.test(url.pathname)) return '/home';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/home';
  }
}
