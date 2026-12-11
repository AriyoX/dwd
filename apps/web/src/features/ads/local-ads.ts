import { isPublicHttpsUrl } from '@dwd/core';
import { dwdSiteOrigins } from '@/lib/site-url';

const feedPath = '/tonight-ads.json';
const eventPath = '/events/the-link-up';

function dwdUrl(value: string) {
  if (!isPublicHttpsUrl(value)) return null;
  const url = new URL(value);
  return dwdSiteOrigins.includes(url.origin) ? url : null;
}

export function bannerFeedUrl(configured?: string) {
  const value = configured?.trim();
  if (!value || value === feedPath) return feedPath;
  const url = dwdUrl(value);
  if (url?.pathname === feedPath && !url.search && !url.hash) return feedPath;
  return isPublicHttpsUrl(value) ? value : null;
}

export function bannerImageUrl(image: string) {
  const url = dwdUrl(image);
  return url?.pathname.startsWith('/ads/') ? `${url.pathname}${url.search}` : image;
}

export function bannerDestination(destination: string) {
  const url = dwdUrl(destination);
  return url?.pathname === eventPath ? `${eventPath}${url.search}${url.hash}` : destination;
}
