const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// The postcodes, packed by `place-data/src/areas.ts`.
config.resolver.assetExts.push("bin");
// `src/never.ts` uses the server's own rules for what someone never eats. `simulator/build.sh` packs them too.
config.watchFolders.push(path.join(__dirname, "../server/src"));
config.resolver.nodeModulesPaths.push(path.join(__dirname, "node_modules"));

module.exports = config;
