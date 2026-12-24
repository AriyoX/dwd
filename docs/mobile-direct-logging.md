# DWD direct logging

## Live Activity update

[iPhone 1.1 (11)](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/builds/7612fb4f-c12f-4d38-8c7b-d3e3a052940f) updates the opt-in Live Activity. People who can see your Lock Screen may see your session duration, drink and chaser counts, elapsed time since the last alcoholic drink and plan progress. Turn off Live Activities in DWD Settings to stop sharing those details on that screen.

The personal limit appears as a count when all servings match. Mixed servings use the existing alcohol-based percentage. Quick Log and sessions without reliable plan amounts omit the progress bar. A chaser leaves the last drink timer unchanged. Expand the Island to open the existing confirmation for ending the night as host, leaving as a member or finishing an individual session.

## Internal release on 23 December 2026

| Platform | Candidate | Distribution |
| --- | --- | --- |
| iPhone | [1.1 (10)](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/builds/f3914ba4-7f8c-446a-b85b-a431e02d8ca9) | [Apple TestFlight](https://appstoreconnect.apple.com/apps/6820117651/testflight/ios) via [EAS upload](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/submissions/e466e428-0ebc-4c9f-a349-a795c2845c66) |
| Android | [0.2.0 (11)](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/builds/a238042e-d75d-4e74-b81c-9bfd2bbb023f) | Signed APK from the testing profile |

Apple processed build `6849cb8e-f695-430f-b696-bb553ad20155` with zero errors or warnings. It is valid, has no non-exempt encryption and is in internal testing for **Bender Buddies - dwd Internal Testing** (three testers). TestFlight expires on 23 March 2027. The 1.0 App Store submission still has build 8, waiting for review with manual release. The baseline remains at `a273811`. Build 9 stayed on EAS because its extension included iPad.

The production iOS profile now uses the latest EAS image with Expo scene support. Both signed binaries in build 10 report Xcode 27.1, iPhoneOS 27.1, minimum 16.4 and device family 1. The app keeps its distribution certificate, private Keychain group, production push, Sign in with Apple, URL schemes, associated domains and privacy data declarations. The new extension uses its own App Store profile for `com.dwd.app.logging` with the same certificate.

On Android, download the APK on the test phone and choose **Update** when prompted. Use a separate test device if the installed copy has a different signer or higher version. Keep the installed copy and its local data. The SHA-256 digest of the APK is `ADD6CD8942D7D341854616DAE09E8A38102857E6FF4A8B1E75851A3BCAB0C2B3`.

## Verification

- 710 unit tests and 198 mobile tests passed. Type checking, lint, Expo Doctor (21 checks), Expo dependency checks and production exports for both platforms passed.
- Standalone Swift tests covered separate processes, an interrupted reader, duplicate taps, stale controls, Undo, membership, plan changes and existing receipts. A signed EAS archive verifies compilation and entitlements. A physical iPhone is still required for background execution and runtime checks below.
- Android's APK signer matched the prior build on the isolated emulator. The update from version code 9 to 11 kept the guest session, its chaser and denied notification permission. Guest Settings and Appearance worked in both themes, including Android Back and a smaller display at 140% font scale.
- Before and after Settings captures use the actual screen components with local demo data in Expo Go. The floating tools button belongs to Expo Go. TalkBack focus and activation were checked on the reminders screen, including opening Customise. Spoken output and signed-in delivery against a real account remain unverified.

## Install and use

1. Open TestFlight with the invited Apple Account, select dwd, and install or update to 1.1 (11). Launch DWD once. Leave existing Quick Log data on the phone.
2. Touch and hold the Home Screen, choose Edit → Add Widget, search for DWD and add the medium widget.
3. Enter Quick Log and confirm age eligibility, or open a planned night. If DWD asks which night to use, choose it in the app. The Home Screen shows Quick Log or the planned end time. Direct buttons require iOS 17 or later. The iOS 16.4 fallback opens DWD.
4. For the Lock Screen and supported Dynamic Island, enable Settings → Live Activities. Guests can reach Settings from Quick Log → Session options. Allow Live Activities in iPhone settings if blocked. Unlock to act. Press and hold the Island to expand it. Dismissing the activity does not finish the session.
5. “Saved on device” means a Quick Log entry is recorded locally. Account sync runs through DWD. “Pending” means the night write is unconfirmed. Reopen DWD with a connection and the same account to retry. Review warnings in DWD. Undo on the widget applies only to the exact, unclaimed Quick Log tap. After import, use Quick Log or Entries.

## Storage and execution

The app uses Expo SDK 57. The `@bacons/apple-targets` plugin generates the extension from `apps/mobile/targets/logging`. The project plugin registers the React Native bridge and restricts the extension to the phone device family. Both targets compile the Swift sources in `_shared`. Keep the logging plugin before apple-targets in the plugin list so the Xcode modification runs after target creation.

Both controls invoke an authenticated [LiveActivityIntent](https://developer.apple.com/documentation/widgetkit/adding-interactivity-to-widgets-and-live-activities) in the host process. This permits a native write while React Native is unavailable. An intent may start the host in the background. Widget timelines carry a random destination nonce, expiry, control availability, short status and an optional Undo identifier. ActivityKit also receives the current session summary for display. The extension receives no user ID, night title, participant name, history or token.

The host writes a protected atomic journal in Application Support. The widget reads a separate presentation item in a dedicated Keychain access group. No App Group container or shared defaults are needed. Keep the app's original private Keychain group first. Only the host stores a short-lived access token in its private Keychain, with no refresh token. The existing auth provider owns refresh. Signing checks must compare both group lists to the signed profiles and check the extension lacks the host's private group.

Each accepted tap gets a UUID and timestamp before any request. Quick Log reserves its first session ID without creating an empty history item. The store rejects a different active session, a finished or linked session and unresolved transfers. It treats an already imported ID, including a corrected or deleted entry, as a replay. Acknowledgement follows durable local commit. Guest actions never call a night RPC.

Planned writes check the signed-in member against a new night snapshot and bind the plan revision and exact main item. The native sender uses the same log_drink and log_water parameters as the app. It never acknowledges plan or time warnings. Interrupted responses retain the same UUID. Foreground recovery uses the actor-bound sender and the existing Entries confirmation queue. Shared bottle pours require live availability. An uncertain pour is checked for its existing receipt and otherwise requires an explicit choice in DWD.

## Settings

The notifications route and both reminder routes render one screen. This phone controls device delivery. Night reminders controls personal pace, planned end and optional timed log checks. The first opt-in enables pace and planned end only. Turning the switch off saves the selected categories locally per account for a later explicit opt-in. The existing server interval remains unchanged. No preference writes occur at sign-in or upgrade.

The current pause RPC applies to scheduled check-ins. It does not silence every kind of alert. The update RPC clears a mute when periodic and daily checks are both disabled, so the UI requests an explicit resume before such an edit during a pause. Optional daily 6 pm check-ins replace weekend and holiday scheduling while enabled. No new campaign, migration or production database change is involved.

## Device acceptance

- Update over build 8. Confirm existing guest and account history, pending entries, Apple sign-in, Google sign-in and invitation links survive.
- On iOS 17 or later enter an eligible empty guest Quick Log. Background DWD, use Drink, Shot and Chaser, try Undo, then reopen. Check exact entries and times. Repeat with the app process terminated and with an account. Check rapid double taps and two distinct actions.
- In a planned night, select a different participant in DWD and use the widget. Verify on another signed-in device that only your own entry arrives before reopening DWD. Repeat from an expanded Live Activity. Confirm that a locked phone requires authentication to act. Check that the compact Island shows the drink count and elapsed time without exposing a name or night title.
- Test a changed main item, chaser-only mode, a depleted bottle, the plan boundary and the planned end. Verify no silent substitution, no implicit acknowledgement, and the correct review prompt.
- Disconnect, log, reconnect, reopen and check exactly one entry. Repeat with expired auth, sign-out, account switching, conversion, leaving and finishing. Old controls must never create a fresh session.
- Dismiss the activity, confirm the Home Screen still works and turn off Live Activities. Check VoiceOver, large text, dark mode, denied permissions, reminder opt-outs, custom schedules and the notification inbox.

## Native test

From `apps/mobile` with a Swift toolchain on macOS or Linux, run the following in a fresh temporary directory for test data.

```sh
work=$(mktemp -d)
swiftc targets/logging/_shared/Journal.swift targets/logging/_shared/NightWrite.swift tests/native/main.swift -o "$work/test"
"$work/test" "$work/journal" prepare
"$work/test" "$work/journal" tap
"$work/test" "$work/journal" restore
```

This exercises the journal across separate native processes. It cannot verify WidgetKit scheduling, hardware authentication, the React Native bridge or actual device installation.
