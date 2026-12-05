// The plugin chains an Android step and an iOS step; each mock runs its action on a fake file kept on the config.
jest.mock('expo/config-plugins', () => ({
  withInfoPlist: (config, action) => {
    action({ ...config, modResults: config.__plist });
    return config;
  },
  withAndroidManifest: (config, action) => {
    action({ ...config, modResults: config.__manifest });
    return config;
  },
}));
const withGarminLink = require('./withGarminLink');

const run = (plist) => {
  const cfg = { __plist: plist, __manifest: { manifest: {} } };
  withGarminLink(cfg);
  return cfg.__plist;
};
const runAndroid = (manifest) => {
  const cfg = { __plist: {}, __manifest: { manifest } };
  withGarminLink(cfg);
  return cfg.__manifest.manifest;
};

describe('withGarminLink', () => {
  test('adds the return scheme, the Garmin Connect query scheme and the Bluetooth messages', () => {
    const plist = run({});
    expect(plist.CFBundleURLTypes[0].CFBundleURLSchemes).toEqual([withGarminLink.URL_SCHEME]);
    expect(plist.LSApplicationQueriesSchemes).toEqual(['gcm-ciq']);
    expect(plist.NSBluetoothPeripheralUsageDescription).toMatch(/Garmin/);
    expect(plist.NSBluetoothAlwaysUsageDescription).toMatch(/Garmin/);
  });

  test('keeps existing schemes and does not add ours twice', () => {
    const first = run({ CFBundleURLTypes: [{ CFBundleURLSchemes: ['discores'] }], LSApplicationQueriesSchemes: ['other'] });
    const second = run(first);
    const all = second.CFBundleURLTypes.flatMap((t) => t.CFBundleURLSchemes);
    expect(all.filter((s) => s === 'discores-ciq')).toHaveLength(1);
    expect(all).toContain('discores');
    expect(second.LSApplicationQueriesSchemes.sort()).toEqual(['gcm-ciq', 'other']);
  });

  test('lets the Android app see Garmin Connect, once, keeping other queries', () => {
    const m = runAndroid({ queries: [{ package: [{ $: { 'android:name': 'other.app' } }] }] });
    const names = m.queries[0].package.map((p) => p.$['android:name']);
    expect(names).toEqual(['other.app', withGarminLink.GARMIN_CONNECT_PACKAGE]);
    const again = runAndroid(m);
    expect(again.queries[0].package.filter((p) => p.$['android:name'] === withGarminLink.GARMIN_CONNECT_PACKAGE)).toHaveLength(1);
    expect(runAndroid({}).queries[0].package).toHaveLength(1);
  });
});
