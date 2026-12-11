import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBannerAds, parseBannerAds } from '../apps/mobile/src/lib/banner-ads';
import campaigns from '../apps/web/public/tonight-ads.json';

const campaign = {
  id: 'ride-home',
  advertiser: 'Partner',
  title: 'Your ride home',
  cta: 'Book a ride',
  url: 'https://partner.example/book',
};

afterEach(() => vi.unstubAllGlobals());

describe('public sponsor feed', () => {
  it('keeps the completed Link Up memories last and available after the event', () => {
    const ads = parseBannerAds(campaigns, Date.parse('2026-10-21T12:00:00Z'));
    expect(ads?.map((ad) => ad.id)).toEqual([
      'baby-steps-waitlist',
      'super-badass-records-studio',
      'sundiata-beach-resort',
      'kuri-hotel',
      'the-link-up-2026',
    ]);
    expect(ads?.at(-1)).toMatchObject({
      title: 'The Link Up memories',
      cta: 'View event photos',
      sponsored: false,
      url: 'https://dwd.ug/events/the-link-up',
    });
  });

  it('pauses The Link Up at the configured cutoff while retaining the other campaigns', () => {
    const ads = parseBannerAds(campaigns, Date.parse('2026-12-11T00:00:00+03:00'));
    expect(ads?.map((ad) => ad.id)).toEqual([
      'baby-steps-waitlist',
      'super-badass-records-studio',
      'sundiata-beach-resort',
      'kuri-hotel',
    ]);
  });

  it('validates campaigns, labels sponsorship, and preserves their display order', () => {
    const ads = parseBannerAds({
      ads: [campaign, { ...campaign, id: 'weekend', tone: 'amber' }],
    });
    expect(ads?.map((ad) => [ad.id, ad.sponsored, ad.tone])).toEqual([
      ['ride-home', true, 'plum'],
      ['weekend', true, 'amber'],
    ]);
  });

  it.each([
    'javascript:alert(1)',
    'http://partner.example',
    'dwd://account',
    'https://a:b@host.test',
  ])('rejects unsupported destinations and image URLs: %s', (url) => {
    expect(parseBannerAds({ ads: [{ ...campaign, url }] })).toBeNull();
    expect(parseBannerAds({ ads: [{ ...campaign, imageUrl: url }] })).toBeNull();
  });

  it('skips malformed and duplicate campaigns without discarding valid ones', () => {
    expect(
      parseBannerAds({ ads: [null, { ...campaign, title: '' }, campaign, campaign] }),
    ).toHaveLength(1);
  });

  it('distinguishes an intentionally disabled placement from a broken feed', () => {
    expect(parseBannerAds({ ads: [] })).toEqual([]);
    expect(parseBannerAds({ ads: [null] })).toBeNull();
    expect(parseBannerAds({ items: [] })).toBeNull();
    expect(parseBannerAds({ ads: Array.from({ length: 11 }, () => campaign) })).toBeNull();
  });

  it('fetches public configuration without credentials and supports cancellation', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: () => ({ ads: [campaign] }) });
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const ads = await loadBannerAds('https://dwd.example/ads.json', controller.signal);
    expect(fetch).toHaveBeenCalledWith('https://dwd.example/ads.json', {
      credentials: 'omit',
      signal: controller.signal,
    });
    expect(ads?.[0]?.url).toBe(campaign.url);
  });

  it('does not fetch invalid addresses and falls back on HTTP errors', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    expect(await loadBannerAds('http://dwd.example/ads.json', signal)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(await loadBannerAds('https://dwd.example/ads.json', signal)).toBeNull();
  });
});
