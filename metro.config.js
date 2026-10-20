const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The Homebrew watchman on the dev machine is broken; Metro's own file watcher is enough.
config.resolver.useWatchman = false;

module.exports = config;
