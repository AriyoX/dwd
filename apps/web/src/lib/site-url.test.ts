import { describe, expect, it } from 'vitest';
import { resolveAuthSiteUrl, resolveSiteUrl } from './site-url';

describe('deployment origins', () => {
  it('keeps preview auth and invite links on the preview deployment', () => {
    expect(
      resolveSiteUrl({
        VERCEL: '1',
        VERCEL_ENV: 'preview',
        VERCEL_URL: 'dwd-review.vercel.app',
        NEXT_PUBLIC_SITE_URL: 'https://dwd.example',
      }),
    ).toBe('https://dwd-review.vercel.app');
  });
  it('uses the canonical domain in production and removes a trailing slash', () => {
    expect(resolveSiteUrl({ VERCEL: '1', NEXT_PUBLIC_SITE_URL: 'https://dwd.example/' })).toBe(
      'https://dwd.example',
    );
  });
  it('supports the initial Vercel deployment before a custom domain is configured', () => {
    expect(resolveSiteUrl({ VERCEL: '1', VERCEL_URL: 'dwd.vercel.app' })).toBe(
      'https://dwd.vercel.app',
    );
  });
  it.each([
    'http://dwd.example',
    'javascript:alert(1)',
    'http://localhost:3000',
    'https://user:password@example.com',
  ])('rejects an invalid hosted origin: %s', (url) => {
    expect(() => resolveSiteUrl({ VERCEL: '1', NEXT_PUBLIC_SITE_URL: url })).toThrow();
  });
  it('only defaults to localhost outside Vercel', () => {
    expect(resolveSiteUrl({})).toBe('http://localhost:3000');
    expect(() => resolveSiteUrl({ VERCEL: '1' })).toThrow();
  });
});

describe('email callback origins', () => {
  const environment = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    NEXT_PUBLIC_SITE_URL: 'https://dwd.ug',
  };

  it.each(['dwd.ug', 'www.dwd.ug', 'dwdug.vercel.app', 'drink-with-desire.vercel.app'])(
    'keeps the initiating host %s',
    (host) => {
      expect(resolveAuthSiteUrl(environment, new Headers({ host }))).toBe(`https://${host}`);
    },
  );

  it('accepts an approved forwarded host and ignores an unrelated one', () => {
    const host = 'dwdug.vercel.app';
    expect(
      resolveAuthSiteUrl(environment, new Headers({ host, 'x-forwarded-host': 'www.dwd.ug' })),
    ).toBe('https://www.dwd.ug');
    expect(
      resolveAuthSiteUrl(environment, new Headers({ host, 'x-forwarded-host': 'untrusted.test' })),
    ).toBe('https://dwdug.vercel.app');
  });

  it('falls back to the configured site for unapproved hosts', () => {
    const headers = new Headers({
      host: 'dwd.ug.untrusted.test',
      'x-forwarded-host': 'dwd.ug, untrusted.test',
    });
    expect(resolveAuthSiteUrl(environment, headers)).toBe('https://dwd.ug');
  });

  it('keeps previews and local development on their configured origin', () => {
    expect(
      resolveAuthSiteUrl(
        { ...environment, VERCEL_ENV: 'preview', VERCEL_URL: 'dwd-preview.vercel.app' },
        new Headers({ host: 'dwd.ug' }),
      ),
    ).toBe('https://dwd-preview.vercel.app');
    expect(
      resolveAuthSiteUrl(
        { NEXT_PUBLIC_SITE_URL: 'http://localhost:3100' },
        new Headers({ host: 'localhost:3100' }),
      ),
    ).toBe('http://localhost:3100');
  });
});
