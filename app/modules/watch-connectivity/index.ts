// JS side of the phone <-> watch sync module (issue #147). iOS only; every export is a safe no-op on
// Android so call sites don't need to special-case the platform themselves.
import { Platform } from 'react-native';
import { requireNativeModule, EventEmitter, type EventSubscription } from 'expo-modules-core';

export type WatchContext = {
  roundId: string;
  courseName: string;
  holeCount: number;
  pars: number[];
  hole: number;
  myScores: Record<number, number>;
};

/** A score tap sent from the watch: hole -> new stroke count, for the round it's currently showing. */
export type WatchMessage = { roundId: string; hole: number; strokes: number };

type NativeModule = {
  isSupported(): boolean;
  activate(): void;
  updateContext(context: Record<string, unknown>): void;
};

type EventMap = { onWatchMessage: (message: WatchMessage) => void };

const native: NativeModule | null = Platform.OS === 'ios' ? requireNativeModule('WatchConnectivity') : null;
const emitter: EventEmitter<EventMap> | null = native ? new EventEmitter<EventMap>(native as any) : null;

let activated = false;

/** Starts the WatchConnectivity session. Safe to call more than once; does nothing on Android or without a paired watch. */
export function activateWatchSync(): void {
  if (!native || activated) return;
  activated = true;
  native.activate();
}

/**
 * Sends the signed-in user's own view of a round to the watch: course, pars, which hole is open, and their
 * own scores only. Call this whenever any of that changes (round loads, hole changes, a score is entered).
 */
export function sendRoundToWatch(context: WatchContext): void {
  if (!native) return;
  native.updateContext(context);
}

/** Fires when the watch taps +/- for a hole. Returns a no-op unsubscribe on Android. */
export function onWatchMessage(listener: (message: WatchMessage) => void): EventSubscription {
  if (!emitter) return { remove() {} };
  return emitter.addListener('onWatchMessage', listener);
}
