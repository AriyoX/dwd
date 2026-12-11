import origins from '@dwd/core/site-origins.json';

export function siteUrl() {
  const configured = process.env.EXPO_PUBLIC_SITE_URL?.trim() || origins.productionOrigin;
  const url = new URL(configured);
  if (
    url.username ||
    url.password ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')))
  )
    throw new Error('DWD website unavailable.');
  return url.origin === origins.redirectOrigin ? origins.productionOrigin : url.origin;
}
