import { describe, expect, it } from 'vitest';
import { bannerDestination, bannerFeedUrl, bannerImageUrl } from './local-ads';

describe('ad links across DWD origins', () => {
  it.each(['dwd.ug', 'www.dwd.ug', 'dwdug.vercel.app'])(
    'resolves bundled links on the current deployment for %s',
    (host) => {
      expect(bannerFeedUrl(`https://${host}/tonight-ads.json`)).toBe('/tonight-ads.json');
      expect(bannerImageUrl(`https://${host}/ads/banner.jpg?v=1`)).toBe('/ads/banner.jpg?v=1');
      expect(bannerDestination(`https://${host}/events/the-link-up?ref=card#photos`)).toBe(
        '/events/the-link-up?ref=card#photos',
      );
    },
  );

  it('keeps a different feed and its external links', () => {
    const external = 'https://dwd.ug.example/tonight-ads.json';
    expect(bannerFeedUrl(external)).toBe(external);
    expect(bannerImageUrl('https://partner.example/ads/banner.jpg')).toBe(
      'https://partner.example/ads/banner.jpg',
    );
    expect(bannerDestination('https://partner.example/events/the-link-up')).toBe(
      'https://partner.example/events/the-link-up',
    );
    expect(bannerFeedUrl('http://dwd.ug/tonight-ads.json')).toBeNull();
  });
});
