import { createRequire } from 'node:module';
import { IOSConfig } from 'expo/config-plugins';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig from '../apps/mobile/app.config';
import native from '../apps/mobile/app.json';

afterEach(() => vi.unstubAllEnvs());
describe('native store configuration', () => {
  it('targets only the iPhone device family for the initial App Store release', () => {
    vi.stubEnv('EAS_BUILD_PROFILE', 'production');
    const config = appConfig({
      config: native.expo,
      projectRoot: '/fixture',
      staticConfigPath: null,
      packageJsonPath: '/fixture/package.json',
    });
    expect(IOSConfig.DeviceFamily.getDeviceFamilies(config)).toEqual([1]);
  });
  it('declares account-linked, non-tracking support requests in the iOS manifest', () => {
    expect(native.expo.ios.privacyManifests.NSPrivacyCollectedDataTypes).toContainEqual({
      NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeCustomerSupport',
      NSPrivacyCollectedDataTypeLinked: true,
      NSPrivacyCollectedDataTypeTracking: false,
      NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
    });
  });
  it('gives Expo Router a callable decoder for guest links and sign-in callbacks', () => {
    const mobile = createRequire(new URL('../apps/mobile/package.json', import.meta.url));
    const config = mobile('./metro.config.js') as {
      resolver: {
        resolveRequest: (
          context: { originModulePath: string },
          name: string,
          platform: string,
        ) => {
          filePath: string;
        };
      };
    };
    for (const platform of ['ios', 'android']) {
      const { filePath } = config.resolver.resolveRequest(
        { originModulePath: mobile.resolve('query-string') },
        'decode-uri-component',
        platform,
      );
      const decode = mobile(filePath) as (value: string) => string;
      expect(decode('guest')).toBe('guest');
      expect(decode('dwd%3A%2F%2Fjoin%2Fab%3D')).toBe('dwd://join/ab=');
      expect(() => decode('%E0%A4%A')).not.toThrow();
    }
  });
  it('supplies the iOS motion purpose string required by the linked Expo Location SDK', () => {
    const location = native.expo.plugins.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-location',
    );
    expect(location).toEqual([
      'expo-location',
      expect.objectContaining({ motionUsagePermission: expect.stringMatching(/\S/) }),
    ]);
  });
  it('declares Android notification permission, the reminder channel and keyboard resize', () => {
    expect(native.expo.android.permissions).toContain('android.permission.POST_NOTIFICATIONS');
    expect(native.expo.android.blockedPermissions).not.toContain(
      'android.permission.POST_NOTIFICATIONS',
    );
    expect(native.expo.plugins).toContainEqual([
      'expo-notifications',
      { defaultChannel: 'dwd-reminders' },
    ]);
    expect(native.expo.android.softwareKeyboardLayoutMode).toBe('resize');
  });
  it('passes the EAS Firebase file setting into the Android build', () => {
    vi.stubEnv('GOOGLE_SERVICES_JSON', '/fixture/google-services.json');
    const config = appConfig({
      config: native.expo,
      projectRoot: '/fixture',
      staticConfigPath: null,
      packageJsonPath: '/fixture/package.json',
    });
    expect(config.android?.googleServicesFile).toBe('/fixture/google-services.json');
  });
  it.each([undefined, 'https://dwdug.vercel.app', 'https://www.dwd.ug'])(
    'keeps the production association hosts in a build configured with %s',
    (site) => {
      vi.stubEnv('EXPO_PUBLIC_SITE_URL', site);
      const config = appConfig({
        config: native.expo,
        projectRoot: '/fixture',
        staticConfigPath: null,
        packageJsonPath: '/fixture/package.json',
      });
      const hosts = ['dwd.ug', 'dwdug.vercel.app'];
      expect(config.ios?.associatedDomains).toEqual(hosts.map((host) => `applinks:${host}`));
      expect(config.android?.intentFilters?.map((filter) => filter.data)).toEqual(
        hosts.map((host) => [
          { host, scheme: 'http', pathPrefix: '/join/' },
          { host, scheme: 'https', pathPrefix: '/join/' },
        ]),
      );
    },
  );
  it('keeps an isolated HTTPS build associated with its own host', () => {
    vi.stubEnv('EXPO_PUBLIC_SITE_URL', 'https://dwd-preview.example');
    const config = appConfig({
      config: native.expo,
      projectRoot: '/fixture',
      staticConfigPath: null,
      packageJsonPath: '/fixture/package.json',
    });
    expect(config.ios?.associatedDomains).toEqual(['applinks:dwd-preview.example']);
    expect(config.android?.intentFilters).toHaveLength(1);
    expect(config.android?.intentFilters?.[0]?.data).toContainEqual({
      scheme: 'https',
      host: 'dwd-preview.example',
      pathPrefix: '/join/',
    });
  });
  it.each(['production', 'testing'])(
    'enforces HTTPS for %s even if an Expo command sets development NODE_ENV',
    (profile) => {
      vi.stubEnv('EAS_BUILD_PROFILE', profile);
      vi.stubEnv('NODE_ENV', 'development');
      const config = appConfig({
        config: native.expo,
        projectRoot: '/fixture',
        staticConfigPath: null,
        packageJsonPath: '/fixture/package.json',
      });
      expect(config.ios?.infoPlist?.['NSAppTransportSecurity']).toEqual({
        NSAllowsArbitraryLoads: false,
      });
    },
  );
  it('allows Metro networking only for the explicit development build', () => {
    vi.stubEnv('EAS_BUILD_PROFILE', 'development');
    const config = appConfig({
      config: native.expo,
      projectRoot: '/fixture',
      staticConfigPath: null,
      packageJsonPath: '/fixture/package.json',
    });
    expect(config.ios?.infoPlist?.['NSAppTransportSecurity']).toMatchObject({
      NSAllowsArbitraryLoads: true,
    });
  });
});
