// The phone's end of the watch link: a thin, safe wrapper around the native Garmin module (modules/garmin-ciq). Where the
// module is missing (Android, Expo Go, builds made before the watch link) every call does nothing and says so, so the rest of
// the app never has to check. What messages mean is decided in src/domain/watchLink.ts; this file only carries them.

import { Linking } from 'react-native';
import GarminCiq from '../../modules/garmin-ciq';
import { parseWatchMessage, type WatchMessage } from '../domain/watchLink';

export const GARMIN_URL_SCHEME = 'discores-ciq';

export type SendResult = 'sent' | 'failed' | 'no-watch' | 'unavailable';

/** True when this build can talk to a watch. */
export const watchLinkAvailable = (): boolean => GarminCiq != null;

/**
 * Garmin Connect's answer to "which watch?" is a link ending in device-select-resp. The native side only accepts a link whose
 * scheme is ours (GARMIN_URL_SCHEME), but the phone can deliver it under the app's other scheme, so a link that is Garmin's
 * answer is given our scheme here. Any other link is left alone.
 */
export function asGarminReturn(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/*device-select-resp/i.test(url) ? url.replace(/^[a-z][a-z0-9+.-]*:\/*/i, `${GARMIN_URL_SCHEME}://`) : url;
}

let started = false;

/**
 * Starts Garmin's library, once. It is not started when the app opens or when a round opens, only when the player uses a Garmin
 * watch (taps Start on watch, or has done so before), so a phone that has no Garmin watch never runs Garmin's code.
 */
export function ensureLink(): boolean {
  if (!GarminCiq) return false;
  if (!started) {
    started = true;
    GarminCiq.start(GARMIN_URL_SCHEME);
  }
  return true;
}

/** Starts the link and listens for Garmin Connect's return after the player chooses a watch. Returns a function that stops it. */
export function startWatchLink(onMessage: (m: WatchMessage) => void, onStatus?: (connected: boolean) => void): () => void {
  if (!ensureLink() || !GarminCiq) return () => {};
  const subs = [
    GarminCiq.addListener('onMessage', (e) => {
      const parsed = parseWatchMessage(e?.message, Math.floor(Date.now() / 1000));
      if (parsed) onMessage(parsed);
    }),
    GarminCiq.addListener('onStatus', (e) => onStatus?.(!!e?.connected)),
  ];
  const link = Linking.addEventListener('url', ({ url }) => {
    GarminCiq?.handleUrl(asGarminReturn(url));
  });
  return () => {
    subs.forEach((s) => s.remove());
    link.remove();
  };
}

/** Opens Garmin Connect so the player can choose their watch. False when this build has no watch link. */
export function chooseWatch(): boolean {
  if (!ensureLink() || !GarminCiq) return false;
  GarminCiq.chooseWatch();
  return true;
}

export async function sendToWatch(message: Record<string, unknown>): Promise<SendResult> {
  if (!ensureLink() || !GarminCiq) return 'unavailable';
  try {
    return await GarminCiq.send(message);
  } catch {
    return 'failed';
  }
}
