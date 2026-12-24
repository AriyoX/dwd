const { IOSConfig } = require('expo/config-plugins');
const { withXcodeProjectBeta } = require('@bacons/apple-targets/build/with-bacons-xcode');
const fs = require('node:fs');
const path = require('node:path');

module.exports = (config) => {
  for (const filePath of ['DWDLoggingBridge.m', 'DWDLogging.swift']) {
    config = IOSConfig.XcodeProjectFile.withBuildSourceFile(config, {
      filePath,
      contents: fs.readFileSync(path.join(__dirname, 'logging', filePath), 'utf8'),
      overwrite: true,
    });
  }
  // Registered before apple-targets so this mod runs after it creates the target.
  // Its widget template defaults to both iPhone and iPad even on phone-only apps.
  return withXcodeProjectBeta(config, (mod) => {
    const target = mod.modResults.rootObject.props.targets.find(
      (candidate) => candidate.props.name === 'DWDWidget',
    );
    if (!target) throw new Error('DWDWidget was not generated. Check the Expo plugin order.');
    target.setBuildSetting('TARGETED_DEVICE_FAMILY', '1');
    return mod;
  });
};
