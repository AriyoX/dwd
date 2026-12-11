import origins from '@dwd/core/site-origins.json';

export const legacySiteOrigins = [...origins.compatibleOrigins, origins.originalOrigin];
export const dwdSiteOrigins = [
  origins.productionOrigin,
  origins.redirectOrigin,
  ...legacySiteOrigins,
];

export function resolveSiteUrl(environment: Record<string, string | undefined>): string {
  const previewUrl =
    environment['VERCEL_ENV'] === 'preview' ? environment['VERCEL_URL'] : undefined;
  const configuredUrl =
    previewUrl ??
    environment['NEXT_PUBLIC_SITE_URL'] ??
    environment['VERCEL_PROJECT_PRODUCTION_URL'] ??
    environment['VERCEL_URL'];
  if (!configuredUrl) {
    if (environment['VERCEL'] === '1') throw new Error('The deployment site URL is missing.');
    return 'http://localhost:3000';
  }
  const url = new URL(configuredUrl.includes('://') ? configuredUrl : `https://${configuredUrl}`);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (
    url.username ||
    url.password ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    (environment['VERCEL'] === '1' && local)
  ) {
    throw new Error('Use an HTTPS application URL for this deployment.');
  }
  return url.origin;
}

/** Email links and the cookies that initiated them belong to the same serving origin. */
export function resolveAuthSiteUrl(
  environment: Record<string, string | undefined>,
  headers: Pick<Headers, 'get'>,
): string {
  const fallback = resolveSiteUrl(environment);
  if (environment['VERCEL_ENV'] === 'preview') return fallback;

  const trusted = [fallback, ...dwdSiteOrigins].map((origin) => new URL(origin));
  for (const name of ['x-forwarded-host', 'host']) {
    const host = headers.get(name)?.trim().toLowerCase();
    const match = trusted.find((url) => url.host === host);
    if (match) return match.origin;
  }
  return fallback;
}
