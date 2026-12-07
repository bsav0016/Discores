// Puts Garmin's Connect IQ iOS library where the Garmin module's podspec expects it, so CocoaPods links AND embeds it in the app.
//
// Why this exists: the first TestFlight build crashed at launch with "Library not loaded: @rpath/ConnectIQ.framework/ConnectIQ".
// Garmin's library is a dynamic framework, and pulling it in as a Swift package (React Native's spm_dependency) links it into a
// helper library but never copies it into the app, so iOS cannot find it. A vendored framework in a podspec is the standard way
// to get it copied (CocoaPods adds the "Embed Pods Frameworks" step).
//
// Garmin's licence does not let us keep a copy of the library in this repo, so it is fetched from Garmin's own repository when
// the iOS project is generated (`expo prebuild`, which the build service runs) and is ignored by git.
const { withDangerousMod } = require('expo/config-plugins');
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

function withGarminFramework(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      ensureFramework(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);
}

module.exports = withGarminFramework;
module.exports.ensureFramework = ensureFramework;
module.exports.destinationFor = destinationFor;
module.exports.VERSION = VERSION;
