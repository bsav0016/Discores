jest.mock('expo/config-plugins', () => ({ withDangerousMod: (config) => config }));
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ensureFramework, destinationFor, VERSION } = require('./withGarminFramework');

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
