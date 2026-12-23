# DWD iOS 1.0 release record

Updated 23 December 2026. Apple app `6820117651` uses `com.dwd.app` and the existing Expo project `@ahumuza/drink-with-desire`. App Store Connect reports version 1.0 (8) is waiting for review. Public release remains manual and requires owner approval.

## Builds

- The October Apple upload failed validation with error 90683. The linked location library required a motion usage string. The release now includes the purpose string. DWD does not read motion data. The store profile was refreshed for production push with the existing signing identity.
- [0.2.0 (6) on EAS](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/builds/5eb635de-d05f-4684-bb4a-f1a1a74d05f5) passed Apple processing and reached TestFlight. Before the new build, Apple reported three installed internal testers. Build 6 expires on 21 March 2027.
- [1.0 (7) on EAS](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/builds/045c6391-9379-42f6-8f44-f8275121be3d) uses the iOS version override and remote build numbering. The shared Expo version remains 0.2.0 for Android.
- [EAS Submit](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/submissions/8e518131-a7f7-4665-922b-57c08f50d386) finished. Apple upload `0de06e86-f9a3-47c8-bbdc-02675b819a8a` reached COMPLETE with no errors. Build 7 is VALID and IN_BETA_TESTING. Apple assigned it to both existing internal groups, including the group with three testers. UK English testing notes were verified. Build 7 expires on 22 March 2027. No installation of this build was verified on a physical iPhone.
- Build 7 was the first 1.0 candidate and supported iPhone and iPad. Apple warning 90725 says uploads and submissions from April 2027 require Xcode 27 and the iOS 27 SDK or later.
- The final EAS record and signed IPA both report 1.0 (7). The archive targets iOS 16.4 and later, built with Xcode 26.6 and the iOS 26.5 SDK. Verified both associated domains, Apple sign-in, production push, disabled debugging, HTTPS, production service origins, ten declared collection types and eleven packaged privacy manifests. The release includes the existing store profile expiring 7 October 2027. EAS skipped its online profile lookup after a 401 and used local validation.

## iPhone launch

- [EAS Submit for build 8](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/submissions/48f7de13-76da-4d13-8596-36722c775c32) finished. Apple upload `cb9ae5c2-4fff-49d0-8893-88037c0a7cff` reached COMPLETE with no errors and the same future SDK warning as build 7. Apple reports VALID and IN_BETA_TESTING through 22 March 2027. The internal testing group had two testers on the final check. Group membership was not changed during this update. A device installation of build 8 has not been independently verified.
- Apple recorded the iOS submission on 23 December 2026 at 07:59 UTC. Verified build 8 is attached to version 1.0, both the version and submission report `WAITING_FOR_REVIEW`, and the release type is `MANUAL`.
- [Build 1.0 (8)](https://expo.dev/accounts/ahumuza/projects/drink-with-desire/builds/54086036-985d-41cd-b253-4d0d8bce9e74) targets iPhone. The signed device family changed from `[1, 2]` to `[1]`. Verified the archived JavaScript was byte-for-byte identical to build 7. The bundle ID, URL schemes, minimum OS, production services, signing entitlements and privacy declarations were preserved.
- Set `ios.supportsTablet` to `false`. A regression test checks Expo's resolved production device family. A future universal build needs that test, configuration, iPad screenshots and tablet QA updated together.
- Apple processed the UK English iPhone gallery in two sizes. The three original captures are Quick Log (IMG_2724), Night Details (IMG_2726) and Manage (IMG_2737). Verified all six files by checksum, size and order at 1179 × 2556 and 1290 × 2796. The larger files are resized copies. No personal names, dated account history or obscured screens were included.

## Changes in the candidate

- Sign-in and registration now move focus through the fields and submit from the keyboard. Connection failures show a retry message. Larger controls and text safeguards help on smaller phones.
- Quick Log and its history have safer back navigation for guest and signed-in sessions, recovery copy feedback and fewer permission interruptions. Updated the tour and native tab presentation.
- Fixed Expo Router’s query parser when the patched decoder loads as an ES module. An encoded callback or a guest query could previously fail with a non-callable decoder.
- Added the Customer Support privacy category for signed-in tickets. Android keeps its current version and Play release.

## App Store Connect

- [Distribution](https://appstoreconnect.apple.com/apps/6820117651/distribution/ios/version/inflight) has the UK English name, subtitle, description, keywords, Lifestyle category, [marketing site](https://dwd.ug), [support](https://dwd.ug/support), [privacy policy](https://dwd.ug/privacy) and copyright 2026 Ariyo Ahumuza.
- The Apple review contact matches the address authorised by the owner. One production email/password authentication succeeded with the designated TestFlight demo account. Only that test session was signed out. The private review fields and notes were read back successfully. Do not paste credentials into tickets, logs or screenshots.
- The US base price and all 174 automatically priced storefronts are free. All 175 current storefronts and new storefronts are selected, with no preorders. Apple reports an unreleased app and `CANNOT_SELL`. No storefront is confirmed live. Check the reason in Pricing and Availability and check agreements before approval.
- Apple reports `TRADER_STATUS_NOT_PROVIDED` for 27 EU storefronts. The account holder must complete [Digital Services Act status](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) under Business → Agreements. Apple displays verified trader contacts publicly in the EU. The private App Review contact is a separate record.
- The age floor is 18+ and the South Korean rating is 19+. The declaration covers frequent alcohol references, wellness and advertising. DWD requires users to meet their local drinking age too. Apple defines [user-generated content for the age questionnaire](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) in terms of broad distribution. Shared nights are private, with reports, blocking and photo approval. Recheck moderation before release. The current content-rights declaration covers third-party content. Confirm rights to all sponsored assets and local eligibility before launch.
- Under the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), keep product imagery and promotions free of encouragement to drink excessively, underage drinking or suggestions that DWD determines driving safety.

## App Privacy answers to verify

The owner's [App Privacy](https://appstoreconnect.apple.com/apps/6820117651/distribution/privacy) preview showed all ten types below linked to the account for **App Functionality**. Coarse Location also listed **Product Personalization**. The native manifest declares no tracking across companies. The public privacy label has not been independently verified.

| Apple data type     | Evidence and scope                                                          |
| ------------------- | --------------------------------------------------------------------------- |
| Name                | Account display name and guest names in a shared night                      |
| Email Address       | Account sign-in and recovery, including optional Apple relay addresses      |
| User ID             | Authentication, membership, entries and sync                                |
| Device ID           | Device push registration                                                    |
| Coarse Location     | Country and holiday region. Coordinates are matched locally                 |
| Health              | Personal drinking records, pace and related reminders                       |
| Photos or Videos    | User-selected photos uploaded for approval                                  |
| Customer Support    | Signed-in reports and feedback, including replies                           |
| Other User Content  | Private night names, plans and entries                                      |
| Product Interaction | Notification delivery, read, open and action state and reminder suppression |

DWD does not upload the address book or precise coordinates. The banner feed is requested without credentials. Confirm whether anyone uses reminder attribution for measuring engagement or sends promotional campaigns. If so, review Analytics and Developer’s Advertising or Marketing for the affected types before publishing. Review [Apple's data definitions](https://developer.apple.com/app-store/app-privacy-details/) and [publication confirmation](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/). Never publish a Data Not Collected label for this version.

## Checks and remaining device work

- Build 8 passed 703 unit tests and 195 mounted mobile tests, workspace type checking, lint, Expo Doctor 21/21, Expo dependency check with the existing React exclusion and the production iOS export. The lockfile dry run, production web build and Android export passed earlier in this release.
- A separate Metro bundle exercised guest, invite, encoded callback and malformed query parsing on iOS and Android. Both origins and Apple's CDN served association files matching the app and invitation path. The Apple token readiness endpoint returned 200. Apple and Google providers were enabled. Real OAuth and universal-link launches still require a device.
- Updated five dependencies, including the URI decoder and Zod. The production dependency audit still reports 12 high and 5 moderate findings including transitive packages. The remaining advisories concern plist in the build chain, minimatch in fingerprint tooling and css-what via SVG rendering. Bottle artwork uses bundled designs. Check for compatible upstream patches before release.
- On a real iPhone, update over build 7 in [TestFlight](https://appstoreconnect.apple.com/apps/6820117651/testflight/ios). Verify account and unsynced entries survive. Use a separate test device for fresh-install checks. Try Apple and Google sign-in, password recovery, guest logging offline, rejoining after reconnect, invitations from both domains, photos, reports, blocking, push reception and opening, permission denials, background and resume, sign-out, dark mode, VoiceOver and large text. Test deletion only with a disposable account.
- For the iPhone-only build, use [iPhone screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) with approved demo data and no private participant names, invitation codes or notifications. Check [iPad compatibility mode](https://docs.expo.dev/distribution/app-stores/) before launch. A future native iPad release will need tablet layouts, testing and iPad screenshots.
- Monitor App Review for reviewer questions or a decision. Keep manual release in place until the owner authorises public distribution.

## Working tree for this release

This list includes the earlier mobile polish and release configuration. The unrelated domain announcement edits are excluded.

- `.gitignore`
- `apps/mobile/app.json`
- `apps/mobile/app/(tabs)/_layout.tsx`
- `apps/mobile/app/(tabs)/index.tsx`
- `apps/mobile/app/_layout.tsx`
- `apps/mobile/app/onboarding.tsx`
- `apps/mobile/app/quick-history.tsx`
- `apps/mobile/app/quick-log.tsx`
- `apps/mobile/app/welcome.tsx`
- `apps/mobile/eas.json`
- `apps/mobile/metro.config.js`
- `apps/mobile/package.json`
- `apps/mobile/plugins/query-decoder.cjs`
- `apps/mobile/src/components/auth-screen.tsx`
- `apps/mobile/src/components/bottle-picker.tsx`
- `apps/mobile/src/components/permission-reminder.tsx`
- `apps/mobile/src/components/quick-log-ads.tsx`
- `apps/mobile/src/components/quick-log-controls.tsx`
- `apps/mobile/src/components/screen.tsx`
- `apps/mobile/src/components/text-field.tsx`
- `apps/mobile/src/lib/auth-actions.ts`
- `apps/mobile/src/lib/feature-tour.ts`
- `apps/mobile/src/providers/permissions-provider.tsx`
- `apps/mobile/tests/integration/offline.test.tsx`
- `apps/mobile/tests/integration/permissions.test.tsx`
- `apps/mobile/tests/integration/quick-log.test.tsx`
- `apps/web/package.json`
- `docs/app-store-readiness.md`
- `docs/ios-release-2026-12-22.md`
- `docs/ios-testflight.md`
- `docs/manual-internal-build-qa.md`
- `docs/mobile-release-readiness.md`
- `eslint.config.mjs`
- `package-lock.json`
- `package.json`
- `packages/core/package.json`
- `packages/data/package.json`
- `scripts/check-mobile-build-env.mjs`
- `tests/mobile-auth.test.ts`
- `tests/mobile-build-env.test.ts`
- `tests/mobile-store-config.test.ts`
