# React Native mobile development

The implementation notes below record the original native baseline. For current shipped
features and remaining device checks, use [Mobile release readiness](mobile-release-readiness.md);
for the signed iPhone build, use [Build and test dwd on iPhone](ios-testflight.md).
For the 1.1 TestFlight update, see [Direct logging and Settings](mobile-direct-logging.md).

The native client lives in `apps/mobile`, using Expo SDK 57, React Native, Expo Router, and the existing `@dwd/core`, `@dwd/contracts`, and `@dwd/data` packages. The web app remains the reference for product behavior. This mobile update does not change its UI or database.

## Implemented

- Tonight, History, and Account use the platform's native tab bar, with SF Symbols on iOS.
- The supplied DWD vector wordmark retains its trimmed bounds and aspect ratio. It renders in plum in light mode and warm white in dark mode. Regenerate it with `node scripts/generate-mobile-brand.mjs` when the source vector changes.
- System, Light, and Dark appearance choices persist on the device. The palette covers screens, forms, sheets, native navigation, and status bar. System follows the device's appearance setting.
- Illustrated first-launch onboarding with persistent completion/skip, distinct native sign-in, signup/adult confirmation, confirmation/code/resend, password recovery/reset, branded Google browser authentication and complete-profile flows. All product screens require a restored session and completed profile; recovery sessions remain isolated. Sessions persist through Expo SQLite with foreground/background token refresh. Invitation destinations survive onboarding, authentication and cold starts. Hosted callback setup and installed-build verification remain pending; see [Native authentication and onboarding](mobile-auth.md).
- Start a night: name, planned duration, an explicit water-only or drinks plan, planned quantities, and a quick-log drink.
- Join a night: paste a web invite link or code, preview the host and night, join, and set a personal plan.
- Active night: plan status, quick logging, planned/preset/custom drinks, water, activity timeline, and undo within the existing 15-minute correction window.
- Hosts can log for their existing managed guests, share an invite code through the native share sheet, extend the night, or end it. Account members log for themselves; members can leave a night.
- Plan editing uses the existing revision check. Drink logging preserves server-required plan/end-time acknowledgments and reuses the action's UUID/timestamp for warning confirmation and an immediate retry after an uncertain save.
- RLS-protected Realtime changes invalidate the canonical snapshot. Focus, foreground, pull-to-refresh, and periodic reconciliation recover missed updates.
- Finished-night history and individual recaps preserve the server's group/personal history scope.

## Design and interaction

Apply `.agents/skills/apple-design/SKILL.md` as the main design reference, translated into native components. `animate-expo` supplies native implementation details. Keep the warm DWD palette and concise labels from the web flow: start/join → plan → log → recap.

Use the system font, size-specific tracking, scalable text, flexible row heights, and at least 48-point controls. Buttons respond on press-in; the action commits on release. Reanimated animates only transform/opacity for 120 ms, with scale removed under Reduce Motion. Successful logging pairs visible completion with a single success haptic; unavailable haptics never block saving.

Use native stack transitions and native form sheets for joining, logging, and plans. The OS owns gesture tracking, velocity, interruption, and dismissal. Tabs are peer destinations; keep their platform default behavior. Native tab materials honor Reduce Transparency with a solid alternative. Avoid stacking translucent content surfaces or introducing custom drag physics where the platform already handles the interaction. Keep cancel, back, and Undo easy to reach.

## Start the app

From the repository root:

```powershell
Copy-Item apps/mobile/.env.example apps/mobile/.env.local
# Set the same DWD Supabase URL and publishable key used by apps/web/.env.local.
npm install
npm run mobile
```

`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configure the account connection. Optional `EXPO_PUBLIC_SITE_URL` sets the website opened by Terms and Privacy. Expo requires static `process.env.EXPO_PUBLIC_…` access to inline these values. Never bundle a Supabase secret or service-role key. Use the existing typed data APIs and shared schemas, with server RPCs enforcing membership, idempotency, and warnings. See [Supabase's Expo setup](https://docs.expo.dev/guides/using-supabase/).

The iOS Simulator requires macOS and Xcode. Windows can run Metro and export the native JS bundle; EAS can build signed iOS binaries. Expo Go is useful for basic development; custom extensions require a development build. See [Expo development builds](https://docs.expo.dev/develop/development-builds/use-development-builds/).

## Live Activities and Home Screen quick logging

The iPhone 1.1 internal build includes a medium WidgetKit widget and an opt-in Live Activity. Interactive controls require iOS 17. On iOS 16.4 the widget opens the app. The implementation uses a host-side native App Intent to persist taps when React Native is unavailable. A dedicated Keychain access group shares display data. The host keeps the journal and authentication private.

The [implementation and device checklist](mobile-direct-logging.md) cover signing, offline replay, warning handling, privacy and remaining iPhone checks. See [Apple interactivity guidance](https://developer.apple.com/documentation/widgetkit/adding-interactivity-to-widgets-and-live-activities), [ActivityKit](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities), [Expo Widgets](https://docs.expo.dev/versions/v57.0.0/sdk/widgets/) and [EAS app extensions](https://docs.expo.dev/build-reference/app-extensions/). Push-to-start and remote ActivityKit updates remain outside this release.

## Planned: Ads

Add advertising as a future monetization option. Start by evaluating clearly labeled placements on recaps or history, away from active-night logging. Ads must not block logging, help, invitations or offline recovery, and should reserve stable space so content does not jump as an ad loads.

Before implementation, choose the provider and formats, review age/region eligibility and consent requirements, and update store privacy disclosures and the privacy policy for the actual data collected. Request tracking permission only if the chosen implementation requires it. Keep ad loading independent from the night and avoid targeting based on personal drink logs. No ad SDK, tracking permission or advertising UI is included in the current build.

## Remaining mobile work

See [Mobile UI and web parity review](mobile-ui-and-parity-review.md) for the October 2026 UI pass, emulator verification and prioritized feature handoff to Sol.

Hosted native auth redirects and installed-build callback verification, persistent offline replay, photo memories, native push delivery, and profile/account editing remain follow-up work. Help/check-ins, reminder controls, managed-guest creation/editing/removal and shared-bottle tracking are implemented; see [Native night features](mobile-night-features.md). Logging currently needs a connection; immediate retries retain their identity while that screen remains mounted, but no persistent offline outbox is shipped yet.

## Verification and device checks

Run mobile TypeScript, targeted ESLint, mobile flow unit tests, and native Metro exports. These validate types, code paths, and bundling; they do not validate physical gesture feel or signed extensions. This update passed the mobile compatibility check, workspace TypeScript, targeted ESLint, all 236 unit tests, and iOS/Android bundling. A read-only Supabase RPC check verified anonymous access is denied. Authenticated end-to-end and physical-device checks remain pending; the Android emulator disconnected during visual QA.

On a release build on a real iPhone and the slowest supported Android device, check:

- Logo bounds/colour; persisted System/Light/Dark choices; system appearance changes; status bar and keyboard appearance.
- VoiceOver/TalkBack labels, largest text size, Reduce Motion, Reduce Transparency, keyboard dismissal, and scroll reachability in all sheets.
- Press cancellation by dragging away, sheet flick dismissal, interruption/reversal, and same-moment visual/haptic logging feedback.
- Start/join/plan/log/water/undo/end/history flow against a test account; duplicate taps and dropped responses; account-user versus managed-guest permissions.
- Realtime reconnect, missed-update recovery, foreground refresh, stale-plan revision errors, expired invites, and sign-out/account switching without stale personal data.
