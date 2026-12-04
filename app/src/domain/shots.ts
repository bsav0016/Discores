// Throw tracking for the person scoring a round (the owner's own seat only). Pure functions: no phone APIs here.
//
// A "Throw" tap records where the player stands at the START of a throw, so a throw's length is the distance from its
// tap to the next tap (the next throw, or the Holed tap at the basket). A throw added with no position (forgot to tap,
// or a penalty) still counts as a stroke but has no length.

export type ShotKind = 'throw' | 'penalty' | 'unknown' | 'holed';

export type Shot = {
  hole: number;
  seq: number;
  kind: ShotKind;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  taken_at: string;
};

export type DistanceUnit = 'ft' | 'm';

const EARTH_RADIUS_M = 6_371_000;
const M_TO_FT = 3.28084;

/** Great-circle distance in metres between two points. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Shots of one hole in the order they were taken. */
export function holeShots(shots: Shot[], hole: number): Shot[] {
  return shots.filter((s) => s.hole === hole).sort((a, b) => a.seq - b.seq);
}

/** Strokes counted by the taps on a hole: every shot except the Holed marker. */
export function strokesOnHole(shots: Shot[], hole: number): number {
  return holeShots(shots, hole).filter((s) => s.kind !== 'holed').length;
}

export function isHoled(shots: Shot[], hole: number): boolean {
  return holeShots(shots, hole).some((s) => s.kind === 'holed');
}

/** meters: the length when it can be trusted. raw: the distance between the two taps even when it is too small to trust (a putt). */
export type ThrowSummary = { n: number; kind: ShotKind; meters: number | null; raw: number | null };

/**
 * Every stroke of a hole with its length in metres (null when it cannot be known or is too small to trust). Only a throw
 * tapped at its start, followed directly by another position (the next throw's tap or the Holed tap), has a length. A throw
 * followed by a penalty or a missed throw has none, because we do not know where it landed.
 */
export function throwSummary(shots: Shot[], hole: number): ThrowSummary[] {
  const list = holeShots(shots, hole);
  const out: ThrowSummary[] = [];
  list.forEach((s, i) => {
    if (s.kind === 'holed') return;
    const next = list[i + 1];
    let meters: number | null = null;
    let rawLength: number | null = null;
    if (s.kind === 'throw' && s.lat !== null && s.lng !== null && next && next.lat !== null && next.lng !== null) {
      const raw = distanceMeters({ lat: s.lat, lng: s.lng }, { lat: next.lat, lng: next.lng });
      rawLength = raw;
      meters = usableLength(raw, s.accuracy_m, next.accuracy_m) ? raw : null;
    }
    out.push({ n: out.length + 1, kind: s.kind, meters, raw: rawLength });
  });
  return out;
}

/** The longest known throw of a round, in metres, or null when none has a length. */
export function longestThrow(shots: Shot[], holeCount: number): number | null {
  let best: number | null = null;
  for (let h = 1; h <= holeCount; h++) {
    for (const t of throwSummary(shots, h)) if (t.meters !== null && (best === null || t.meters > best)) best = t.meters;
  }
  return best;
}

/** Feet in the US (and the few other places that use them), metres elsewhere. */
export function unitForRegion(region: string | undefined): DistanceUnit {
  return region === 'US' || region === 'LR' || region === 'MM' ? 'ft' : 'm';
}

export function formatDistance(meters: number, unit: DistanceUnit): string {
  return unit === 'ft' ? `${Math.round(meters * M_TO_FT)} ft` : `${Math.round(meters)} m`;
}

/**
 * Phone GPS is a few metres off, more under trees. A length is only worth showing when it is clearly bigger than the
 * error of the two positions it comes from.
 */
export function usableLength(meters: number | null, accuracyA: number | null, accuracyB: number | null): boolean {
  if (meters === null) return false;
  const error = (accuracyA ?? 15) + (accuracyB ?? 15);
  return meters >= 15 && meters > error;
}

export type Reconcile =
  | { kind: 'ok' }
  | { kind: 'set-score'; strokes: number } // no score entered yet: use the taps
  | { kind: 'ask'; counted: number; entered: number }; // taps and score disagree: ask which is right

/** What to do when the player taps Holed: compare the throws counted with the score already entered for the hole. */
export function reconcile(counted: number, entered: number | undefined): Reconcile {
  if (entered === undefined) return { kind: 'set-score', strokes: counted };
  if (entered === counted) return { kind: 'ok' };
  return { kind: 'ask', counted, entered };
}
