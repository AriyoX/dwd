# dwd.ug domain migration

The initial 11 December 2026 checks found that `dwd.ug` redirected to `www.dwd.ug`, The Link Up's R2 bucket accepted uploads from `dwdug.vercel.app` only, and Apple’s association endpoint returned 404 on the two serving hosts. The Vercel redirect and Supabase Auth configuration were updated the same day.

## 1. Serve the apex directly

In the DWD Vercel project's **Settings → Domains**, `dwd.ug` and `dwdug.vercel.app` are assigned directly to Production. `www.dwd.ug` returns a 307 to `dwd.ug` with the original path and query. The redirect uses the existing Cloudflare DNS records. Browser-only Quick Log data on `www.dwd.ug` stays on that origin.

In Vercel's **Production Environment Variables**, `NEXT_PUBLIC_SITE_URL` is `https://dwd.ug`. Retain the existing Supabase URL and public key. Leave the ad feed override unset for bundled campaigns. If an external feed is intentional, retain `NEXT_PUBLIC_DWD_ADS_URL` and the exact external artwork origins in `NEXT_PUBLIC_DWD_AD_IMAGE_ORIGINS`.

Cloudflare returned a four-hour browser cache lifetime for `https://dwd.ug/sw.js`. In **Cloudflare → Rules → Cache Rules**, apply a cache bypass scoped to `dwd.ug/sw.js` and respect the origin cache header. Verify that the service worker can revalidate. Bypass caching for authenticated responses and API routes if a custom rule covers them.

## 2. Configure auth and event uploads

- **Supabase → Authentication.** The Site URL is `https://dwd.ug`. The [hosted redirect list](../supabase/hosted/supabase/config.toml) includes the apex, legacy, preview, local and `dwd://auth/callback` entries. Signup uses [the confirmation code template](../supabase/templates/confirmation.html). Check delivery with a real inbox. Password resets use [the recovery link template](../supabase/templates/recovery.html).
- **Google Auth Platform → Clients.** On the existing web OAuth client, add `https://dwd.ug` and `https://www.dwd.ug` as Authorized JavaScript origins and retain the old production origin. Add and verify `dwd.ug` under **Branding → Authorized domains** if required by the client. Keep `https://kdplbebaotvgcvjggacz.supabase.co/auth/v1/callback` as the provider redirect URI.
- **Apple Developer → Identifiers → Services IDs → Sign in with Apple → Configure.** Add `dwd.ug` and `www.dwd.ug` under Website URLs, retain the legacy domains, and use the same Supabase provider callback as above.
- **Cloudflare → R2 → `the-link-up-memories` → Settings → CORS Policy.** Add both custom origins to the existing browser rule using [the CORS values](link-up-r2-cors.json). Retain the legacy origin, required methods and headers, and private bucket access. In **Turnstile → the event widget → Hostname Management**, add `dwd.ug` and keep `dwdug.vercel.app`. The apex Turnstile entry also covers `www`. Verify a real upload and retry on each serving host.

## 3. Help users move before redirects

On the original browser or installed app, open **Move to dwd.ug** or visit `/quick-log/move` on that same host. Sign in with the original account, wait for Quick Log account saving, and open each pending night to retry or review its entries. Finish draft event uploads on the original host. On `dwd.ug`, use the same account and verify history before removing an old installation.

Guests can **Download guest logs** on the original host and **Restore guest logs** on the new host while signed out. The file contains unclaimed Quick Log sessions. Account-bound sessions and transfers stay on the account sync path. Keep the file private and keep the original browser data until restoration is verified. The restore keeps an active session already on the destination and places a different imported active session in history. Divergent copies stay intact and need review on their original device.

Web app installations and browser push permission belong to each serving origin. Install the new PWA after checking recovery, then enable and verify browser notifications there. Retain the existing VAPID key pair and legacy worker during coexistence. The worker handles push and has no offline app shell, so perform the switch when connected.

## 4. Release and verify native links and search

In **Vercel Production**, set `DWD_APPLE_TEAM_ID` and `DWD_ANDROID_SHA256_FINGERPRINTS`. Use the Apple Developer team and the SHA-256 fingerprint under **Play Console → App integrity → App signing**. Include the direct-install signing fingerprint if those builds need verification. Confirm `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` return direct public JSON on `dwd.ug` and `dwdug.vercel.app`, the two hosts declared by production builds.

In **EAS → Environment variables → production**, set `EXPO_PUBLIC_SITE_URL=https://dwd.ug` and review any `EXPO_PUBLIC_DWD_ADS_URL` override. Build new signed iOS and Android binaries so their App Links and Universal Links include the new domain. Keep `com.dwd.app` and the `dwd` scheme. Check old and new invite links on devices before updating store website, support, privacy and account-deletion URLs.

In **Google Search Console**, verify the `dwd.ug` Domain property with a Cloudflare DNS TXT record or verify the apex URL-prefix property through the existing HTML tag. Submit `https://dwd.ug/sitemap.xml` after verifying canonical and social metadata. Retain the old property for the move.

## Redirect gate

Keep `dwdug.vercel.app` serving `/`, `/home`, `/quick-log`, legacy invite and event links, auth callbacks, APIs, `/sw.js`, the manifest and both association routes for existing users. Preserve complete paths and queries when redirecting eligible legacy routes. Keep a same-origin recovery route and its dependencies for dormant devices with local-only data.
