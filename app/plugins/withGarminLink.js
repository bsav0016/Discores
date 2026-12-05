// What iOS needs before the app may talk to Garmin Connect and a Garmin watch (Garmin's Connect IQ Mobile SDK rules):
// a web-link scheme of our own for Garmin Connect to return to, permission to ask whether Garmin Connect is installed,
// and the Bluetooth usage message. Bluetooth is used only to message the Discores watch app.
const { withInfoPlist } = require('expo/config-plugins');

const URL_SCHEME = 'discores-ciq';
const BLUETOOTH_TEXT = 'Discores uses Bluetooth only to send your round to the Discores app on your Garmin watch and to receive the scores you enter there.';

function withGarminLink(config) {
  return withInfoPlist(config, (cfg) => {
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
