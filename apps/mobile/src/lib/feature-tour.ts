export const FEATURE_TOUR_STEPS = [
  {
    id: 'start',
    route: '/',
    title: 'Quick Log or Plan a Night',
    message:
      'Tap the circle for a drink, Shot for a shot or Chaser for water or soda. Undo reverses a tap. In a night, Edit plan changes the main drink.',
  },
  {
    id: 'join',
    route: '/',
    title: 'Join a night',
    message:
      'Join by invite and review any Quick Log entries to bring over. The host can log for everyone. Give friends access in Group.',
  },
  {
    id: 'entries',
    route: '/history',
    title: 'Past nights',
    message: 'Open a recap for your entries or Memories for photos shared during the night.',
  },
  {
    id: 'notifications',
    route: '/notifications',
    title: 'Notifications',
    message: 'Manage reminders and check-ins here. Your messages appear in the inbox.',
  },
  {
    id: 'reminders',
    route: '/account',
    title: 'Reminder settings',
    message: 'Choose a daily Quick Log check-in or reminders during a night.',
  },
  {
    id: 'settings',
    route: '/account',
    title: 'Appearance',
    message: 'Choose a theme here. To replay the tour, open Explore DWD in Help & privacy.',
  },
] as const;

export type TourStep = (typeof FEATURE_TOUR_STEPS)[number];
export type TourTargetId = TourStep['id'];
export type TourRoute = TourStep['route'];
export type TourBox = { x: number; y: number; width: number; height: number };

/** Both measurements must come from the same native window. */
export function relativeTourBox(target: TourBox, container: TourBox): TourBox {
  return { ...target, x: target.x - container.x, y: target.y - container.y };
}

export function sameTourBox(a: TourBox | null, b: TourBox) {
  return (
    a !== null &&
    (['x', 'y', 'width', 'height'] as const).every((key) => Math.abs(a[key] - b[key]) < 0.5)
  );
}

export function tourScrollOffset(target: TourBox, viewport: TourBox, offset: number) {
  const top = viewport.y + 12;
  const bottom = viewport.y + viewport.height - 12;
  const roomForCard = Math.max(target.y - top, bottom - target.y - target.height);
  if (
    target.y >= top &&
    target.y + target.height <= bottom &&
    roomForCard >= Math.min(200, viewport.height / 2)
  )
    return null;
  return Math.max(0, offset + target.y - top);
}

export function tourSpotlight(target: TourBox, viewport: TourBox): TourBox | null {
  const x = Math.max(viewport.x + 4, target.x - 5);
  const y = Math.max(viewport.y + 4, target.y - 5);
  const right = Math.min(viewport.x + viewport.width - 4, target.x + target.width + 5);
  const bottom = Math.min(viewport.y + viewport.height - 4, target.y + target.height + 5);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

export function tourCardLayout(box: TourBox | null, viewport: TourBox, contentHeight: number) {
  const top = viewport.y + 8;
  const bottom = viewport.y + viewport.height - 8;
  if (!box) return { top, maxHeight: Math.max(0, bottom - top) };
  const above = Math.max(0, box.y - 12 - top);
  const below = Math.max(0, bottom - box.y - box.height - 12);
  if (below >= contentHeight || below >= above) {
    return { top: box.y + box.height + 12, maxHeight: below };
  }
  return { top: Math.max(top, box.y - 12 - contentHeight), maxHeight: above };
}
