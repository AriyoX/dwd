module.exports = {
  type: 'widget',
  name: 'DWDWidget',
  displayName: 'DWD',
  bundleIdentifier: '.logging',
  deploymentTarget: '16.4',
  images: { DWDWordmark: { '3x': '../../assets/dwd-mark.png' } },
  frameworks: ['ActivityKit', 'AppIntents', 'WidgetKit', 'SwiftUI', 'Security'],
  entitlements: {
    'keychain-access-groups': ['$(AppIdentifierPrefix)com.dwd.app.logging.display'],
  },
};
