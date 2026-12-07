// Puts Garmin's Connect IQ iOS library where the Garmin module's podspec expects it, so CocoaPods links AND embeds it in the app.
//
// Why this exists: the first TestFlight build crashed at launch with "Library not loaded: @rpath/ConnectIQ.framework/ConnectIQ".
// Garmin's library is a dynamic framework, and pulling it in as a Swift package (React Native's spm_dependency) links it into a
// helper library but never copies it into the app, so iOS cannot find it. A vendored framework in a podspec is the standard way
// to get it copied (CocoaPods adds the "Embed Pods Frameworks" step).
//
// Garmin's licence does not let us keep a copy of the library in this repo, so it is fetched from Garmin's own repository when
// the iOS project is generated (`expo prebuild`, which the build service runs) and is ignored by git.
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = 'https://github.com/garmin/connectiq-companion-app-sdk-ios';
const VERSION = '1.8.0';
const FRAMEWORK = 'ConnectIQ.xcframework';

/** Where the podspec looks for the framework, relative to the project. */
const destinationFor = (projectRoot) => path.join(projectRoot, 'modules', 'garmin-ciq', 'ios', 'Frameworks', FRAMEWORK);

/**
 * Fetches the framework unless it is already there. `run` and `fsApi` can be replaced in tests. Returns 'present' or 'fetched'.
 * Throws with a clear message when the download fails, so the build stops here instead of crashing on a phone.
 */
function ensureFramework(projectRoot, { run = execFileSync, fsApi = fs, tmp = os.tmpdir } = {}) {
  const destination = destinationFor(projectRoot);
  if (fsApi.existsSync(path.join(destination, 'Info.plist'))) return 'present';

  const work = fsApi.mkdtempSync(path.join(tmp(), 'ciq-ios-'));
  try {
    try {
      run('git', ['clone', '--depth', '1', '--branch', VERSION, REPO, work], { stdio: 'pipe' });
    } catch (error) {
      throw new Error(`Could not download Garmin's Connect IQ iOS library ${VERSION} from ${REPO}: ${error.message}`);
    }
    const source = path.join(work, FRAMEWORK);
    if (!fsApi.existsSync(path.join(source, 'Info.plist'))) {
      throw new Error(`Garmin's repository ${VERSION} has no ${FRAMEWORK}; the layout may have changed.`);
    }
    fsApi.mkdirSync(path.dirname(destination), { recursive: true });
    fsApi.rmSync(destination, { recursive: true, force: true });
    fsApi.cpSync(source, destination, { recursive: true });
  } finally {
    fsApi.rmSync(work, { recursive: true, force: true });
  }
  return 'fetched';
}

// The step that copies Garmin's library into the app. CocoaPods does not: on this project its "frameworks" script never mentions
// ConnectIQ (checked on a Mac build), so the library was linked but missing from the app and iOS killed the app at launch.
// The Xcode project path is relative to ios/ (SRCROOT); the right slice depends on whether this is a device or a simulator build.
const PHASE_NAME = 'Embed Garmin Connect IQ library';
const PHASE_SCRIPT = [
  'set -e',
  'SLICE=ios-arm64',
  'if [ "${PLATFORM_NAME}" = "iphonesimulator" ]; then SLICE=ios-arm64_x86_64-simulator; fi',
  'SRC="${SRCROOT}/../modules/garmin-ciq/ios/Frameworks/ConnectIQ.xcframework/${SLICE}/ConnectIQ.framework"',
  'DEST="${TARGET_BUILD_DIR}/${FRAMEWORKS_FOLDER_PATH}"',
  'if [ ! -d "${SRC}" ]; then echo "error: Garmin library not found at ${SRC}"; exit 1; fi',
  'mkdir -p "${DEST}"',
  // The same copy CocoaPods and Xcode do for any embedded framework: leave out the header and module files (an app has no use
  // for them, and Apple's processing of the uploaded app stopped at "app thinning" with them in).
  'rsync -a --delete --filter "- CVS/" --filter "- .svn/" --filter "- .git/" --filter "- .hg/" --filter "- Headers" --filter "- PrivateHeaders" --filter "- Modules" "${SRC}" "${DEST}/"',
  'if [ -n "${EXPANDED_CODE_SIGN_IDENTITY}" ] && [ "${CODE_SIGNING_ALLOWED}" != "NO" ]; then',
  '  /usr/bin/codesign --force --sign "${EXPANDED_CODE_SIGN_IDENTITY}" ${OTHER_CODE_SIGN_FLAGS:-} --preserve-metadata=identifier,entitlements "${DEST}/ConnectIQ.framework"',
  'fi',
].join('\\n');

/** Adds the copy step to the target called `targetName`, once. Returns true if it added it. */
function embedGarminLibrary(project, targetName) {
  const targets = project.pbxNativeTargetSection();
  const uuid = Object.keys(targets).find((key) => {
    const target = targets[key];
    return typeof target === 'object' && String(target.name).replace(/"/g, '') === targetName;
  });
  if (!uuid) throw new Error(`Could not find the app target "${targetName}" in the Xcode project to add Garmin's library to.`);

  const scripts = project.hash.project.objects.PBXShellScriptBuildPhase || {};
  const already = (targets[uuid].buildPhases || []).some((phase) => String(scripts[phase.value] && scripts[phase.value].name).replace(/"/g, '') === PHASE_NAME);
  if (already) return false;

  project.addBuildPhase([], 'PBXShellScriptBuildPhase', PHASE_NAME, uuid, {
    shellPath: '/bin/sh',
    shellScript: PHASE_SCRIPT,
    inputPaths: [],
    outputPaths: [],
    alwaysOutOfDate: true,
  });
  return true;
}

function withGarminFramework(config) {
  const fetched = withDangerousMod(config, [
    'ios',
    async (cfg) => {
      ensureFramework(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);
  return withXcodeProject(fetched, (cfg) => {
    embedGarminLibrary(cfg.modResults, cfg.modRequest.projectName);
    return cfg;
  });
}

module.exports = withGarminFramework;
module.exports.ensureFramework = ensureFramework;
module.exports.destinationFor = destinationFor;
module.exports.embedGarminLibrary = embedGarminLibrary;
module.exports.PHASE_NAME = PHASE_NAME;
module.exports.PHASE_SCRIPT = PHASE_SCRIPT;
module.exports.VERSION = VERSION;
