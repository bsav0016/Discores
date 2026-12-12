// The phone's Garmin modules list the watch app ids by hand (Swift and Kotlin cannot share a file), and the watch app's manifest
// carries one of them. A typo would leave the phone talking to a watch app that does not exist, which only a real watch would show,
// so this checks the three files agree. (Plain JavaScript like the other scripts tests: the app's TypeScript has no Node types.)
const { readFileSync } = require('fs');
const { join } = require('path');

const root = join(__dirname, '..', '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const hex = (id) => id.replace(/-/g, '').toLowerCase();

const PUBLIC = 'b47d7d58b84348b993c5654a86a04438';
const BETA = '9460a43bfa5b4afa825139dbcaffa5e8';

describe('Garmin watch app ids', () => {
  it('iOS knows the public app, then the beta', () => {
    const swift = read('app/modules/garmin-ciq/ios/GarminCiqModule.swift');
    const ids = [...swift.matchAll(/UUID\(uuidString: "([0-9a-fA-F-]{36})"\)!/g)].map((m) => hex(m[1]));
    expect(ids).toEqual([PUBLIC, BETA]);
    expect(swift).toMatch(/watchAppIds = \[publicWatchAppId, betaWatchAppId\]/);
  });

  it('Android knows the same two, in the same order', () => {
    const kotlin = read('app/modules/garmin-ciq/android/src/main/java/expo/modules/garminciq/GarminCiqModule.kt');
    const list = kotlin.match(/WATCH_APP_IDS = listOf\(([\s\S]*?)\)/)?.[1] ?? '';
    expect([...list.matchAll(/"([0-9a-f]{32})"/g)].map((m) => m[1])).toEqual([PUBLIC, BETA]);
  });

  it('the watch app is built with one of them', () => {
    const id = read('garmin/manifest.xml').match(/<iq:application [^>]*\bid="([0-9a-f]{32})"/)?.[1];
    expect([PUBLIC, BETA]).toContain(id);
  });
});
