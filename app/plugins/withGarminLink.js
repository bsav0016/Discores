// What iOS needs before the app may talk to Garmin Connect and a Garmin watch (Garmin's Connect IQ Mobile SDK rules):
// a web-link scheme of our own for Garmin Connect to return to, permission to ask whether Garmin Connect is installed,
// and the Bluetooth usage message. Bluetooth is used only to message the Discores watch app.
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

const URL_SCHEME = 'discores-ciq';
const BLUETOOTH_TEXT = 'Discores uses Bluetooth only to send your round to the Discores app on your Garmin watch and to receive the scores you enter there.';

// Android 11 and later hide other apps unless the manifest says which ones the app looks for: ours looks for Garmin Connect.
const GARMIN_CONNECT_PACKAGE = 'com.garmin.android.apps.connectmobile';
const TETHERED_KEY = 'com.discores.garmin.tethered';

function withGarminLink(config) {
  const withAndroid = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const queries = manifest.queries ?? [{}];
    const first = queries[0] ?? {};
    const packages = first.package ?? [];
    if (!packages.some((p) => p.$['android:name'] === GARMIN_CONNECT_PACKAGE)) {
      packages.push({ $: { 'android:name': GARMIN_CONNECT_PACKAGE } });
    }
    first.package = packages;
    queries[0] = first;
    manifest.queries = queries;
    // Only for a test build: GARMIN_TETHERED=1 makes the app talk to Garmin's watch simulator over ADB (see the Android module).
    if (process.env.GARMIN_TETHERED === '1') {
      const app = manifest.application?.[0];
      if (app) {
        const meta = (app['meta-data'] ?? []).filter((m) => m.$['android:name'] !== TETHERED_KEY);
        meta.push({ $: { 'android:name': TETHERED_KEY, 'android:value': 'true' } });
        app['meta-data'] = meta;
      }
    }
    return cfg;
  });
  return withInfoPlist(withAndroid, (cfg) => {
    const plist = cfg.modResults;
    const types = (plist.CFBundleURLTypes || []).filter((t) => !(t.CFBundleURLSchemes || []).includes(URL_SCHEME));
    plist.CFBundleURLTypes = [...types, { CFBundleURLName: 'com.discores.app.garmin', CFBundleURLSchemes: [URL_SCHEME] }];
    const queries = new Set([...(plist.LSApplicationQueriesSchemes || []), 'gcm-ciq']);
    plist.LSApplicationQueriesSchemes = [...queries];
    plist.NSBluetoothPeripheralUsageDescription = BLUETOOTH_TEXT;
    plist.NSBluetoothAlwaysUsageDescription = BLUETOOTH_TEXT;
    return cfg;
  });
}

module.exports = withGarminLink;
module.exports.URL_SCHEME = URL_SCHEME;
module.exports.GARMIN_CONNECT_PACKAGE = GARMIN_CONNECT_PACKAGE;
