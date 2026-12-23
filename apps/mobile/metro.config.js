const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const queryString = require.resolve('query-string');
const decoder = require.resolve('./plugins/query-decoder.cjs');
const resolve = config.resolver.resolveRequest;

// Expo Router 57 uses query-string 7, which calls the decoder as a CommonJS function.
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === 'decode-uri-component' && context.originModulePath === queryString) {
    return { type: 'sourceFile', filePath: decoder };
  }
  return (resolve ?? context.resolveRequest)(context, name, platform);
};

module.exports = config;
