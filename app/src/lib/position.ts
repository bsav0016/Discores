import * as Location from 'expo-location';

export type Position = { lat: number; lng: number; accuracy: number | null };

/** How long a tap waits for a fix before the throw is counted without a position. */
const FIX_TIMEOUT_MS = 10_000;

/**
 * Asks for location while the app is in use (never in the background). Returns true when it is granted. Asked when the
 * player turns throw tracking on, so the system prompt does not appear in the middle of a throw.
 */
export async function ensureLocationPermission(): Promise<boolean> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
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
