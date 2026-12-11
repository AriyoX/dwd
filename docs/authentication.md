# Authentication update, September 16

Google sign-in is enabled on the dedicated `drink-with-desire` project (`kdplbebaotvgcvjggacz`). Migration `20260915201833_google_signup.sql` is applied and the existing seven profiles were preserved. Google identities have no profile until they explicitly confirm adulthood and choose a display name. The public onboarding function uses the caller's validated identity, delegates to a private transaction, and is unavailable to anonymous users.

The hosted redirect allow list now includes `/auth/callback?**` for localhost, the production domains, and the existing Vercel preview pattern. These were added with a targeted Auth configuration update. The existing Site URL and Google credentials were preserved. Google Cloud's authorized redirect URI remains `https://kdplbebaotvgcvjggacz.supabase.co/auth/v1/callback`; `/auth/callback` is the app's separate destination after Supabase completes OAuth. See [Google sign-in with Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google).

## Email confirmation

Signup now uses email codes on web and native. Entering the code confirms the email and establishes a session on that device. The application no longer asks whether a confirmation link was clicked or gates code entry behind an environment flag. The one-hour HttpOnly pending-email cookie contains no password or token. Password-reset emails still use their existing recovery links; older signup links remain supported.

On 11 December 2026, the hosted Supabase project switched to the [signup confirmation template](../supabase/templates/confirmation.html), which displays `{{ .Token }}`. Supabase reports that custom SMTP and email confirmation are enabled and issues eight-digit codes that expire after one hour. The Auth Site URL is `https://dwd.ug`, with callback entries for the apex and the legacy hosts.

To verify delivery, sign up with a test inbox, request a new code and enter the latest code in the app. Keep the SMTP and Google credentials in the provider settings. See [email template variables](https://supabase.com/docs/guides/auth/auth-email-templates).

## Auth email templates

The [templates directory](../supabase/templates) contains the HTML for all six Supabase authentication emails and seven security notifications. Subjects and local paths are listed in [the Supabase config](../supabase/config.toml). The templates use the app’s shared colors and include light and dark styles.

| Supabase template      | File                    | Recipient action                             |
| ---------------------- | ----------------------- | -------------------------------------------- |
| Confirm sign up        | `confirmation.html`     | Enter the code on the signup screen          |
| Invite user            | `invite.html`           | Accept the account invitation                |
| Magic link or OTP      | `magic_link.html`       | Enter the sign-in code                       |
| Change email address   | `email_change.html`     | Confirm the new address                      |
| Reset password         | `recovery.html`         | Open the reset link and choose a password    |
| Reauthentication       | `reauthentication.html` | Enter the code to continue an account change |
| Security notifications | `*_notification.html`   | Contact support if the change was unexpected |

Edit the copy or layout in [the generator](../scripts/generate-auth-emails.mjs), then run `node scripts/generate-auth-emails.mjs`. Use `--check` to verify the HTML and `--payload` to print the subjects and bodies for a targeted Supabase Management API update. For dashboard installation, paste each file into its matching [DWD Email Templates](https://supabase.com/dashboard/project/kdplbebaotvgcvjggacz/auth/templates) entry and set the corresponding subject.

Supabase sends security alerts only when their individual toggles are enabled. The Magic Link or OTP template supplies the message for a passwordless email flow. The current app's sign-in screen uses an email and password and its signup screen verifies email codes. Delivery checks should use a test inbox and the client screen for each active flow.

## Email callback repair, October 7, 2026

`/auth/confirm` now renders the browser handoff directly. Default Supabase verification links can return `access_token` and `refresh_token` in a URL fragment, which a server route cannot read. The browser removes that fragment, posts the session to `/auth/confirm/verify`, and continues to the original destination after Supabase validates the confirmed user and writes the session cookies. Keeping the handoff at the email's exact destination also avoids WebKit dropping the fragment during an additional redirect. No SMTP or hosted Auth configuration change is required for this repair.

Code and token-hash links continue through the server verifier. Email and Google code exchanges now forward `sb_flow_id`, so each callback selects its own PKCE verifier if multiple auth attempts are pending. PKCE links still need the browser that started the flow; token-hash and implicit-session links can establish a session in another browser. Localhost is supported when the link returns to the same local app origin.

Regression coverage follows a real local Supabase `/verify` link in Chromium and WebKit, then loads a protected page to verify the server session. It also checks invalid fragment sessions, reset-link recovery, invitation preservation, and code verifier selection. Public email delivery and the user's original link were not exercised.

## September release status and verification

Validation passed: production build, TypeScript, lint, 151 unit tests, 142 isolated database assertions, and 33 desktop/mobile browser checks across Chromium and WebKit. The browser checks cover both link-only and code-enabled confirmation, pending-email persistence, invalid codes, confirmation in another tab, Google handoff/cancellation, adult onboarding, and the existing signup/invitation workflows. A read-only hosted OAuth request returned Google's authorization page with the correct Supabase callback.

The application changes are in the local workspace; this update did not deploy the web app to Vercel. Supabase security advisories still report the previously documented restricted tables and authenticated RPCs, plus disabled leaked-password checks. The new public onboarding wrapper is security-invoker and introduces no additional exposed security-definer function. See [database access advisories](https://supabase.com/docs/guides/database/database-linter).

The auth browser suite uses only a dedicated local Supabase stack. Set `E2E_SUPABASE_SECRET_KEY` in ignored `.tmp/e2e.env` to create test identities; `E2E_AUTH_DB_CONTAINER` defaults to `supabase_db_dwd-e2e` for fixture cleanup. Code tests use `E2E_CONFIRMATION_CODES=true`; test the shipped link flow with `E2E_CONFIRMATION_CODES=false`. Google handoff/cancellation are controlled in tests; completing real Google consent and public email delivery still require a real account and sender.
