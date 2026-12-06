// The phone's end of the Apple Watch link: a thin, safe wrapper around the native WatchConnectivity module
// (modules/watch-connectivity). Where the module is missing (Android, Expo Go) every call does nothing and
// says so, so the rest of the app never has to check. What messages mean is decided in src/domain/watchLink.ts
// (shared with Garmin); this file only carries them. Mirrors src/native/garminLink.ts's shape so both
// platforms' phone-side wiring reads the same way.

import * as WatchConnectivity from '../../modules/watch-connectivity';
import { parseWatchMessage, type WatchMessage } from '../domain/watchLink';

export type SendResult = 'sent' | 'unavailable';

/** True when this build can talk to a watch. */
export const watchLinkAvailable = (): boolean => WatchConnectivity.isSupported();

/**
 * Starts the link and listens for messages from the watch (hello, score, finish). Unlike Garmin, there is no
 * separate "choose your watch" step and no reachability callback: `updateApplicationContext` (used by
 * `sendToWatch`) is always eventually delivered once the watch can receive it, paired watch or not, so there's
 * nothing useful to resend on a reachability change the way Garmin's transport needs. Returns a function that
 * stops listening.
 */
export function startWatchLink(onMessage: (m: WatchMessage) => void): () => void {
  if (!WatchConnectivity.isSupported()) return () => {};
  WatchConnectivity.activate();
  const sub = WatchConnectivity.onMessage((raw) => {
    const parsed = parseWatchMessage(raw, Math.floor(Date.now() / 1000));
    if (parsed) onMessage(parsed);
  });
  return () => sub.remove();
}

export function sendToWatch(message: Record<string, unknown>): SendResult {
  if (!WatchConnectivity.isSupported()) return 'unavailable';
  WatchConnectivity.send(message);
  return 'sent';
}
