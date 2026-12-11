import type { ConfigContext, ExpoConfig } from 'expo/config';
import origins from '@dwd/core/site-origins.json';

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const buildProfile: unknown = process.env['EAS_BUILD_PROFILE'];
  const developmentBuild =
    buildProfile === 'development' || (!buildProfile && process.env['NODE_ENV'] === 'development');
  const site = new URL(process.env['EXPO_PUBLIC_SITE_URL']?.trim() || origins.productionOrigin);
  const productionOrigins = [origins.productionOrigin, ...origins.compatibleOrigins];
  const linkHosts =
    site.protocol !== 'https:'
      ? []
      : productionOrigins.includes(site.origin) || site.origin === origins.redirectOrigin
        ? productionOrigins.map((origin) => new URL(origin).hostname)
        : [site.hostname];
  const rawProject: unknown = process.env['EXPO_PUBLIC_EAS_PROJECT_ID'];
  const rawTeam: unknown = process.env['DWD_APPLE_TEAM_ID'];
  const projectId = typeof rawProject === 'string' ? rawProject : undefined;
  const team = typeof rawTeam === 'string' ? rawTeam : undefined;
  // EAS file environment variable: Firebase's client configuration, not the
  // FCM service-account private key (that belongs in EAS credentials).
  const rawGoogleServices: unknown = process.env['GOOGLE_SERVICES_JSON'];
  const googleServicesFile = typeof rawGoogleServices === 'string' ? rawGoogleServices : undefined;
  const rawExtra: unknown = config.extra;
  const extra =
    rawExtra && typeof rawExtra === 'object' ? (rawExtra as Record<string, unknown>) : {};
  return {
    ...config,
    name: config.name ?? 'dwd',
    slug: config.slug ?? 'drink-with-desire',
    extra: { ...extra, ...(projectId ? { eas: { projectId } } : {}) },
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        NSAppTransportSecurity: developmentBuild
          ? {
              NSAllowsArbitraryLoads: true,
              NSExceptionDomains: { localhost: { NSExceptionAllowsInsecureHTTPLoads: true } },
            }
          : { NSAllowsArbitraryLoads: false },
      },
      ...(team ? { appleTeamId: team } : {}),
      ...(linkHosts.length
        ? {
            associatedDomains: [
              ...new Set([
                ...(config.ios?.associatedDomains ?? []),
                ...linkHosts.map((host) => `applinks:${host}`),
              ]),
            ],
          }
        : {}),
    },
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      ...(linkHosts.length
        ? {
            intentFilters: [
              ...(config.android?.intentFilters ?? []),
              ...linkHosts.map((host) => ({
                action: 'VIEW' as const,
                autoVerify: true,
                category: ['BROWSABLE' as const, 'DEFAULT' as const],
                data: ['http', 'https'].map((scheme) => ({ scheme, host, pathPrefix: '/join/' })),
              })),
            ],
          }
        : {}),
    },
  };
}
