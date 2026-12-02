// The position of a course a player adds, and the pin picker page they place it with (the site's courses/pin.html, shown in a
// webview). Pure, so it is unit tested; the screens only wire it up.
import { SITE_URL } from './share';

export type CoursePosition = { lat: number; lng: number };

const inRange = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** The address of the picker page, starting from a search for the course (or from a position already chosen). */
export function pinPickerUrl({ name, area, position }: { name: string; area: string; position?: CoursePosition | null }): string {
  const params: string[] = [];
  if (position && inRange(position.lat, position.lng)) {
    params.push(`lat=${position.lat}`, `lng=${position.lng}`);
  }
  const search = [name, area].map((t) => t.trim()).filter(Boolean).join(' ');
  if (search) params.push(`q=${encodeURIComponent(search)}`);
  return `${SITE_URL}courses/pin.html${params.length ? `?${params.join('&')}` : ''}`;
}

export type PinMessage = { kind: 'pick'; position: CoursePosition } | { kind: 'gps' } | null;

/** What the picker page sent to the app: a chosen spot, a request for the phone's location permission, or nothing usable. */
export function parsePinMessage(data: unknown): PinMessage {
  if (typeof data !== 'string' || data.length > 500) return null;
  let v: any;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  if (v.type === 'gps') return { kind: 'gps' };
  if (typeof v.lat === 'number' && typeof v.lng === 'number' && inRange(v.lat, v.lng)) return { kind: 'pick', position: { lat: v.lat, lng: v.lng } };
  return null;
}

/** One line for the add-course screen once a spot is chosen. */
export function describePosition(p: CoursePosition): string {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
}
