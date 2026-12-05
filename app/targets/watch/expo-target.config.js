// Config for the Discores Apple Watch companion app, read by @bacons/apple-targets during `expo prebuild`.
// Stage 1: prove the toolchain end to end (a watch target that builds and runs in the simulator). The real
// hole/score screen and phone <-> watch messaging come in a later stage, once this scaffold is confirmed working.
module.exports = {
  type: 'watch',
  name: 'Discores Watch',
  bundleIdentifier: 'com.discores.app.watchkitapp',
  deploymentTarget: '10.0',
  // No accent color for now: its colorset is the only thing in Assets.xcassets, and compiling any
  // watch asset catalog hits a simulator/SDK version-matching check that our pinned watchOS 10.5
  // runtime fails against the watchOS 11 SDK Xcode 16 ships. Re-add once that's no longer an issue.
};
