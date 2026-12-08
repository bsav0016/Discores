// Makes the iOS build compile Expo's native packages from source instead of linking the prebuilt binaries that ship inside them.
//
// Why: the prebuilt binaries only work with the exact version of expo-modules-core they were built against. This app's lockfile has
// some packages a version ahead of that core (expo-camera 58.0.13 and expo-file-system 58.0.12 need a core newer than the installed
// 58.0.26), and the app then dies at launch with "Symbol not found" before anything is drawn. Building from source cannot mismatch.
// It costs a few minutes of build time. The Podfile reads this property (see its comment about "ios.usePrecompiledModules").
const { withPodfileProperties } = require('expo/config-plugins');

function withSourceBuiltExpoModules(config) {
  return withPodfileProperties(config, (cfg) => {
    cfg.modResults.EXPO_USE_PRECOMPILED_MODULES = 'false';
    return cfg;
  });
}

module.exports = withSourceBuiltExpoModules;
