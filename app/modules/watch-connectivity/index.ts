// Raw transport for the phone <-> Apple Watch link. iOS only; every export is a safe no-op on Android so call
// sites don't need to special-case the platform themselves. This file carries dictionaries and decides nothing —
// what a message means, and the typed wrapper around this transport, live in src/native/appleWatchLink.ts, the
// same split Garmin uses (modules/garmin-ciq is its raw binding, src/native/garminLink.ts is its typed wrapper).
import { Platform } from 'react-native';
import { requireOptionalNativeModule, EventEmitter, type EventSubscription } from 'expo-modules-core';

type NativeModule = {
  isSupported(): boolean;
  activate(): void;
  updateContext(context: Record<string, unknown>): void;
};

type EventMap = { onWatchMessage: (message: Record<string, unknown>) => void };

// Optional: a build without the module (Expo Go, an older build) must not crash when a screen imports this file.
const native: NativeModule | null = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeModule>('WatchConnectivity') : null;
const emitter: EventEmitter<EventMap> | null = native ? new EventEmitter<EventMap>(native as any) : null;

let activated = false;

/** True when this build can talk to a watch. */
export const isSupported = (): boolean => !!native;

/** Starts the WatchConnectivity session. Safe to call more than once; does nothing on Android or without a paired watch. */
export function activate(): void {
  if (!native || activated) return;
  activated = true;
  try {
    native.activate();
  } catch {
    // no watch link on this phone: the rest of the app carries on without it
  }
}

/**
 * Sends a dictionary to the watch via `updateApplicationContext`: always the latest one, delivered once the
 * watch can receive it even if it's unreachable right now. Used for the `start` message (see appleWatchLink.ts).
 */
export function send(message: Record<string, unknown>): void {
  if (!native) return;
  try {
    native.updateContext(message);
  } catch {
    // iOS throws "Device is not paired" on a phone with no Apple Watch (a Garmin player's phone), which crashed opening the second
    // round. Having no Apple Watch is normal, so the failure is ignored.
  }
}

/** Fires on any dictionary the watch sends (hello, score, finish). Returns a no-op unsubscribe on Android. */
export function onMessage(listener: (message: Record<string, unknown>) => void): EventSubscription {
  if (!emitter) return { remove() {} };
  return emitter.addListener('onWatchMessage', listener);
}
