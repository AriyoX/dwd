// The patched decoder is ESM. Keep its malformed-URI handling for incoming links.
module.exports = require('decode-uri-component').default;
