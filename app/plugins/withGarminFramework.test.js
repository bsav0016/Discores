jest.mock('expo/config-plugins', () => ({ withDangerousMod: (config) => config, withXcodeProject: (config) => config }));
const fs = require('fs');
const os = require('os');
const path = require('path');
const xcode = require('xcode');
const { ensureFramework, destinationFor, embedGarminLibrary, PHASE_NAME, PHASE_SCRIPT, VERSION } = require('./withGarminFramework');

const makeProject = () => fs.mkdtempSync(path.join(os.tmpdir(), 'proj-'));

// A fake "git clone" that creates what Garmin's repository holds.
const fakeClone = (calls) => (cmd, args) => {
  calls.push([cmd, ...args]);
  const target = args[args.length - 1];
  fs.mkdirSync(path.join(target, 'ConnectIQ.xcframework', 'ios-arm64'), { recursive: true });
  fs.writeFileSync(path.join(target, 'ConnectIQ.xcframework', 'Info.plist'), '<plist/>');
  fs.writeFileSync(path.join(target, 'ConnectIQ.xcframework', 'ios-arm64', 'marker'), 'x');
};

describe('ensureFramework', () => {
  test('fetches the pinned version once and puts the whole framework where the podspec looks', () => {
    const root = makeProject();
    const calls = [];
    expect(ensureFramework(root, { run: fakeClone(calls) })).toBe('fetched');
    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 5)).toEqual(['git', 'clone', '--depth', '1', '--branch']);
    expect(calls[0]).toContain(VERSION);
    expect(fs.existsSync(path.join(destinationFor(root), 'Info.plist'))).toBe(true);
    expect(fs.existsSync(path.join(destinationFor(root), 'ios-arm64', 'marker'))).toBe(true);
  });

  test('does nothing when the framework is already there', () => {
    const root = makeProject();
    ensureFramework(root, { run: fakeClone([]) });
    const calls = [];
    expect(ensureFramework(root, { run: fakeClone(calls) })).toBe('present');
    expect(calls).toHaveLength(0);
  });

  test('stops the build with a clear message when the download fails, and leaves nothing half-done', () => {
    const root = makeProject();
    const failing = () => {
      throw new Error('network is down');
    };
    expect(() => ensureFramework(root, { run: failing })).toThrow(/Could not download Garmin.*network is down/);
    expect(fs.existsSync(destinationFor(root))).toBe(false);
  });

  test('stops when Garmin changes the layout of their repository', () => {
    const root = makeProject();
    const empty = (cmd, args) => fs.mkdirSync(args[args.length - 1], { recursive: true });
    expect(() => ensureFramework(root, { run: empty })).toThrow(/layout may have changed/);
  });
});

// A real Xcode project file that ships inside a dependency, so the build step is tested against genuine Xcode syntax.
const SAMPLE = path.join(__dirname, '..', 'node_modules', 'react-native-qrcode-svg', 'Example', 'ios', 'Example.xcodeproj', 'project.pbxproj');

describe('embedGarminLibrary', () => {
  const load = () => {
    const project = xcode.project(SAMPLE);
    project.parseSync();
    return project;
  };
  const phasesOf = (project, targetName) => {
    const targets = project.pbxNativeTargetSection();
    const key = Object.keys(targets).find((k) => typeof targets[k] === 'object' && String(targets[k].name).replace(/"/g, '') === targetName);
    return (targets[key].buildPhases || []).map((p) => p.comment);
  };

  test('adds the copy step to the app target, once', () => {
    const project = load();
    expect(embedGarminLibrary(project, 'Example')).toBe(true);
    expect(phasesOf(project, 'Example')).toContain(PHASE_NAME);
    expect(embedGarminLibrary(project, 'Example')).toBe(false);
    expect(phasesOf(project, 'Example').filter((c) => c === PHASE_NAME)).toHaveLength(1);
  });

  test('the step survives being written out and read back (the quoting is valid Xcode syntax)', () => {
    const project = load();
    embedGarminLibrary(project, 'Example');
    const out = path.join(os.tmpdir(), `roundtrip-${Date.now()}.pbxproj`);
    fs.writeFileSync(out, project.writeSync());
    const again = xcode.project(out);
    again.parseSync();
    const scripts = again.hash.project.objects.PBXShellScriptBuildPhase;
    const mine = Object.keys(scripts).find((k) => scripts[k] && String(scripts[k].name).replace(/"/g, '') === PHASE_NAME);
    expect(mine).toBeDefined();
    expect(scripts[mine].shellScript).toContain('ConnectIQ.xcframework');
  });

  test('stops with a clear message when the app target is not found', () => {
    expect(() => embedGarminLibrary(load(), 'NoSuchTarget')).toThrow(/Could not find the app target/);
  });

  test('the copy leaves out headers and modules and signs with the build\'s own flags, like CocoaPods does', () => {
    expect(PHASE_SCRIPT).toContain('--filter "- Headers"');
    expect(PHASE_SCRIPT).toContain('--filter "- Modules"');
    expect(PHASE_SCRIPT).toContain('${OTHER_CODE_SIGN_FLAGS:-}');
  });

  test('the script picks the simulator or device slice, and fails loudly if the library is missing', () => {
    expect(PHASE_SCRIPT).toContain('iphonesimulator');
    expect(PHASE_SCRIPT).toContain('ios-arm64_x86_64-simulator');
    expect(PHASE_SCRIPT).toContain('exit 1');
  });
});
