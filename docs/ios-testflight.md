# Build and test dwd on iPhone

Updated 22 December 2026. Use the existing [DWD app in App Store Connect](https://appstoreconnect.apple.com/apps/6820117651/testflight/ios), bundle ID `com.dwd.app` and Expo project `dd1a6538-e07e-47b2-baed-7d6d9f6c009b`. The installed name is **dwd**. See the [1.0 release record](ios-release-2026-12-22.md) for the current checks and remaining steps.

EAS builds and submits iOS apps from Windows. No local Mac is required for this route. Use the **production** profile for TestFlight: it produces a signed App Store build. The **testing/preview** profiles use internal distribution and are not the TestFlight route. See [Expo's iOS submission guide](https://docs.expo.dev/submit/ios/).

## 1. Set up Apple and Expo

- Confirm your paid Apple Developer membership is active and accept any pending agreements.
- Confirm Sign in with Apple, Push Notifications and Associated Domains on the existing app identifier. Keep the linked DWD app and signing identity.
- Sign in to the Expo account that has access to the existing EAS project. Do not create a second Expo project just to rename the app.

From the repository root:

```powershell
npm ci
Set-Location apps/mobile
npx eas-cli@latest login
npx eas-cli@latest project:info
```

Check that the printed project ID matches the ID above. All remaining EAS commands run from `apps/mobile`.

## 2. Configure the cloud build environment

In the Expo dashboard, verify these variables in the existing **production** environment.

| Variable                               | Value                                               |
| -------------------------------------- | --------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`             | Your intended dwd Supabase project's HTTPS URL      |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | That project's public/publishable key               |
| `EXPO_PUBLIC_SITE_URL`                 | `https://dwd.ug` for the production migration build |
| `DWD_APPLE_TEAM_ID`                    | Your Apple Developer team ID                        |

The checked-in EAS project ID is already configured; leave `EXPO_PUBLIC_EAS_PROJECT_ID` unset unless deliberately changing projects. Local `.env.local` files do not configure EAS cloud builds. Supabase public keys are bundled into the app; never put a service-role key or Apple private key in these public variables. Android's Firebase file is not needed for an iOS build. See [EAS environment variables](https://docs.expo.dev/eas/environment-variables/manage/).

On 22 December the production Apple token readiness endpoint returned HTTP 200, and Supabase reported Apple sign-in enabled. Check sign-in and deletion with a disposable account on a real iPhone. See [provider setup](app-store-readiness.md) for troubleshooting. Keep signing, Apple authentication, APNs and submission credentials separate.

Check the same readiness document for hosted auth redirects, website association, and migrations/functions. TestFlight runs against whichever Supabase project you choose above; use dedicated test accounts.

## 3. Create the signed build

```powershell
npx eas-cli@latest build --platform ios --profile production
```

Reuse the existing Apple team, certificate, App Store profile and APNs credentials. EAS increments the build number remotely. Before upload, inspect the production archive for the expected iOS version, build number, bundle identifier, production push entitlement, privacy manifest and motion permission string. The EAS list can display the shared Expo version when the iOS version is overridden.

## 4. Upload to TestFlight

The production submit profile already targets Apple ID `6820117651`. Use the verified EAS build ID.

```powershell
npx eas-cli@latest submit --platform ios --profile production --id "REPLACE_WITH_EAS_BUILD_ID" --wait
```

[Expo Submit](https://docs.expo.dev/submit/ios/) uploads the binary. Confirm Apple processing succeeds, export compliance is resolved, the build is valid and the existing internal group can install it. Keep public review and release separate.

## 5. Install on your iPhone

Use the Apple Account invited to the existing internal group. Install Apple’s TestFlight app, accept the invitation if prompted, open **dwd** and tap **Update** or **Install**. Check the version and build number before testing. If the update is missing, check **Previous Builds** and the group’s build access in [TestFlight](https://appstoreconnect.apple.com/apps/6820117651/testflight/ios). See [Apple's internal testing instructions](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/).

For each later test build, repeat build and submit. EAS increments the build number; testers update through TestFlight.

## 6. Test before submitting for public release

- Confirm the icon label says **dwd**; force-close and cold-launch in system light and dark modes to see the matching splash. The native splash follows the system appearance before an in-app theme preference can load. Expo Go does not accurately represent the final splash; test the installed release build. See [Expo splash screens](https://docs.expo.dev/versions/latest/sdk/splash-screen/).
- On a small iPhone and a larger iPhone, check large text, VoiceOver, keyboard dismissal, sheets and bottom logging controls. Verify the signed app targets only iPhone (`UIDeviceFamily = [1]`). Check basic usability in iPad compatibility mode too.
- Start/join a night, log the main drink, a chaser and another drink, add a bottle mid-night, and have a second account explicitly join it/use it as their main drink. Existing plans should remain intact until changed by their owner.
- Share an invitation immediately and after closing/reopening the app more than five minutes later. Check renewal after expiry and that revoked invitations remain disabled.
- Test airplane-mode logging, closing/reopening, reconnecting and undo without duplicates. Check reminders, notification opens, photo permissions, Apple/Google/email sign-in, password recovery and account deletion on the installed build.
- Before public App Review, complete screenshots, description, support/privacy URLs, privacy disclosures, age-rating questions and reviewer access/instructions in App Store Connect. Use **dwd** for the store listing too. Redeploy the web app to publish the renamed legal pages and web manifest. Use [App Store readiness](app-store-readiness.md) for remaining release gates.

Live Activities/widgets and ads remain future work. No ad SDK or ad tracking was added to this build; reassess consent and privacy disclosures when that implementation is selected.
