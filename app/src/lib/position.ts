import * as Location from 'expo-location';
import { locationAccess, type LocationAccess } from '@/domain/locationAccess';

export type Position = { lat: number; lng: number; accuracy: number | null };

/** How long a tap waits for a fix before the throw is counted without a position. */
const FIX_TIMEOUT_MS = 10_000;

/** What the phone currently allows. Never shows a prompt. */
export async function readLocationAccess(): Promise<LocationAccess> {
  try {
    return locationAccess(await Location.getForegroundPermissionsAsync());
  } catch {
    return 'blocked';
  }
}

/**
 * Shows the phone's own permission prompt (while the app is in use, never in the background) and returns the answer. The
 * caller explains why first, so the prompt is never a surprise. On iPhone the prompt carries the "Precise" switch.
 */
export async function askLocationAccess(): Promise<LocationAccess> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.granted || !current.canAskAgain) return locationAccess(current);
    return locationAccess(await Location.requestForegroundPermissionsAsync());
  } catch {
    return 'blocked';
  }
}

/** Where the player stands right now, read once at the moment of a tap. Null when there is no permission or no fix in time. */
export async function currentPosition(): Promise<Position | null> {
  try {
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
    ]);
    if (!fix) return null;
    return { lat: fix.coords.latitude, lng: fix.coords.longitude, accuracy: fix.coords.accuracy ?? null };
  } catch {
    return null;
  }
}
