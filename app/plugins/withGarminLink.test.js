jest.mock('expo/config-plugins', () => ({
  withInfoPlist: (config, action) => action({ ...config, modResults: config.__plist }),
}));
const withGarminLink = require('./withGarminLink');

const run = (plist) => withGarminLink({ __plist: plist }).modResults;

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
});
