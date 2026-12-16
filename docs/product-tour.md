# Product tour

## Native tour

The mobile tour is read-only and follows the real screens: Start and Join on
Tonight, the first recap (or empty state) on Entries, notification status on
Notifications, then Reminder settings and Appearance in Settings. It never opens
a live night or creates sample product data. Its route/target definitions live in
`apps/mobile/src/lib/feature-tour.ts`.

Start explains the circle, Chaser, Undo and when to plan a night. Join covers the optional Quick Log review. Group explains host access and granting permission to another member. Resume Quick Log appears on Tonight while a session is active. The tour never starts a session or transfers entries.

`FeatureTourProvider` keeps progress across routes. `TourScreen` owns each page's
scroll view and target refs; `TourTarget` wraps the actual control with a
non-collapsible native view. The overlay is a sibling of the screen, outside its
scroll view, in the same native window. Target and viewport measurements subtract
that common parent's origin, avoiding Android Modal/status-bar offsets. It waits
for matching measurements after navigation or scrolling, and keeps tracking data,
font-size and viewport changes. Missing targets never borrow the previous outline;
the card offers recovery after a short wait. Large text uses a scrollable card.

Back and Next navigate to the step's page. Hardware Back moves to the previous
step, or exits the first step. Skip and Done return to Tonight for initial onboarding
and Settings for replay. Leaving through a tab, header Back or a deep link discards
the tour; returning to that page does not reopen it. The existing local seen
preference remains intact.

Native regression tests cover real screen target registration (including empty
history and active-night changes), cross-page navigation, shared-window offsets,
scrolling, delayed/missing measurements, dismissal and constrained card layouts.

## Web tour

Start Tonight introduces Quick Log and Plan a Night. After Start or Join, practice uses the same circular logging control as live nights. Practice totals appear in the tour card as well as on the night screen.

The tour uses the same `NightFrame`, `TonightView`, `DrinkChooser`, `ParticipantCard`,
`HistoryScreen`, and `SummaryScreen` components as normal app use. It does not render
miniature copies of controls in its explanation cards.

## Adding a step

Define the route, stable `data-tour` target, title, short description, and preferred
placement in `apps/web/src/features/tour/steps.ts`. A step may allow interaction,
intercept a target click to move to another step, or follow a link to another screen
(as History does for the summary). Screen-specific temporary state belongs in
`tour-screens.tsx`, not the coach-mark renderer.

`CoachMark` waits for the route's target using DOM and resize observers. It measures
the real control, selects a placement that fits the viewport, and scrolls it into
view when needed. Only the explanation card and interactive target accept focus
or pointer input. Opening a real drink chooser or help dialog suspends the coach
until that dialog closes. Practice emergency calls are disabled.

Steps on Home or the practice night update search params through Next's native
History API integration, so Next/Back and Tonight/Group switches do not refetch
the current page. The provider prefetches the next distinct screen while the user
reads, deduplicating requests. History still navigates normally because its query
selects a different server data source. Browser tests assert that local step
changes make no foreground server-component requests.

## Data boundary

`tour-screens.tsx` imports presentation components and pure sample operations. It
never mounts the live night controller, outbox, Realtime provider, notifications,
or product server actions. Reserved non-UUID identifiers such as `tour` cannot
identify real database records. The reserved night routes branch before database
queries; History's tour route also bypasses real history loading.

Sample entries exist only in React state. Session storage contains just the normal
return route, under a user-specific key. Refresh resumes the current step with a
fresh practice night. Finish, Skip, close, or navigation away discards the sample
state and removes that session key. Stale tour URLs return to normal app screens.

The existing account `tour_seen` preference and user-specific local fallback control
automatic onboarding. Manual replay does not reset that preference or write product
data. The account preference is a display setting, never an authorization claim.
An authenticated, same-origin POST saves it without invalidating Next's page cache,
so the background save cannot race a step change or throw away prefetched screens.

## Home-screen installation

The app manifest and PNG icons support standalone installation. Home, History
and signed-in Quick Log show a setup reminder outside the tour. Dismissing it
hides it across tabs for 24 hours. Installed apps skip the installation offer
but still show notification setup if needed. On legacy origins, users move
their logs first. Browsers exposing `beforeinstallprompt` receive an install
button. Other browsers get platform-specific instructions. Account → Reminders
keeps setup, recovery steps, a local delivery test and the inbox available.

## Verification

`tour.test.ts` tests route matching, return-path validation, sample-state isolation,
and placement. Playwright covers desktop and mobile navigation, actual logging,
drink and help dialogs, keyboard focus, Back/Next/Skip, account persistence, replay,
refresh, stale routes, cleanup, the install tip, and manifest assets. The real-night
onboarding test replays the tour and confirms its actual entries remain unchanged.
