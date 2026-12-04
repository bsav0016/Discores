import {
  distanceMeters, formatDistance, holeShots, isHoled, longestThrow, reconcile, strokesOnHole, throwSummary, unitForRegion, usableLength,
  type Shot,
} from './shots';

// 0.001 degrees of latitude is about 111 m.
const at = (hole: number, seq: number, kind: Shot['kind'], lat: number | null): Shot => ({
  hole, seq, kind, lat, lng: lat === null ? null : 0, accuracy_m: 5, taken_at: '2026-12-04T12:00:00Z',
});

describe('distanceMeters', () => {
  test('is about 111 m per thousandth of a degree of latitude', () => {
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 0.001, lng: 0 })).toBeCloseTo(111.2, 0);
  });
  test('is zero for the same point', () => {
    expect(distanceMeters({ lat: 40, lng: -75 }, { lat: 40, lng: -75 })).toBe(0);
  });
});

describe('a hole of throws', () => {
  const shots = [
    at(1, 3, 'holed', 0.003), at(1, 1, 'throw', 0), at(1, 2, 'throw', 0.002), at(2, 1, 'throw', 0.01),
  ];
  test('shots come back in order, per hole', () => {
    expect(holeShots(shots, 1).map((s) => s.seq)).toEqual([1, 2, 3]);
  });
  test('the Holed tap is not a stroke', () => {
    expect(strokesOnHole(shots, 1)).toBe(2);
    expect(isHoled(shots, 1)).toBe(true);
    expect(isHoled(shots, 2)).toBe(false);
  });
  test('each throw runs to the next tap, the last to the basket', () => {
    const lengths = throwSummary(shots, 1).map((t) => t.meters);
    expect(lengths).toHaveLength(2);
    expect(lengths[0]).toBeCloseTo(222.4, 0);
    expect(lengths[1]).toBeCloseTo(111.2, 0);
  });
  test('a hole not finished has no length for its last throw', () => {
    expect(throwSummary(shots, 2).map((t) => t.meters)).toEqual([null]);
  });
});

describe('throws without a position', () => {
  test('a missed throw counts as a stroke but has no length, and neither has the throw before it', () => {
    const shots = [at(1, 1, 'throw', 0), at(1, 2, 'unknown', null), at(1, 3, 'throw', 0.002), at(1, 4, 'holed', 0.003)];
    expect(strokesOnHole(shots, 1)).toBe(3);
    const lengths = throwSummary(shots, 1).map((t) => t.meters);
    expect(lengths[0]).toBeNull();
    expect(lengths[1]).toBeNull();
    expect(lengths[2]).toBeCloseTo(111.2, 0);
  });
  test('a penalty stroke has no length', () => {
    const shots = [at(1, 1, 'throw', 0), at(1, 2, 'penalty', null), at(1, 3, 'holed', 0.002)];
    expect(strokesOnHole(shots, 1)).toBe(2);
    expect(throwSummary(shots, 1).map((t) => t.meters)).toEqual([null, null]);
  });
});

describe('longestThrow', () => {
  test('finds the longest known length across the round', () => {
    const shots = [at(1, 1, 'throw', 0), at(1, 2, 'holed', 0.001), at(2, 1, 'throw', 0), at(2, 2, 'holed', 0.003)];
    expect(longestThrow(shots, 2)).toBeCloseTo(333.6, 0);
  });
  test('is null when nothing has a length', () => {
    expect(longestThrow([], 3)).toBeNull();
  });
});

describe('units', () => {
  test('feet in the US, metres elsewhere', () => {
    expect(unitForRegion('US')).toBe('ft');
    expect(unitForRegion('DE')).toBe('m');
    expect(unitForRegion(undefined)).toBe('m');
  });
  test('formatting rounds to whole units', () => {
    expect(formatDistance(100, 'ft')).toBe('328 ft');
    expect(formatDistance(100.4, 'm')).toBe('100 m');
  });
});

describe('usableLength', () => {
  test('needs a known length clearly bigger than the GPS error', () => {
    expect(usableLength(null, 5, 5)).toBe(false);
    expect(usableLength(10, 3, 3)).toBe(false);
    expect(usableLength(60, 5, 5)).toBe(true);
    expect(usableLength(30, 20, 20)).toBe(false);
    expect(usableLength(60, null, null)).toBe(true);
  });
});

describe('reconcile', () => {
  test('uses the taps when no score is entered yet', () => {
    expect(reconcile(3, undefined)).toEqual({ kind: 'set-score', strokes: 3 });
  });
  test('accepts a matching score', () => {
    expect(reconcile(3, 3)).toEqual({ kind: 'ok' });
  });
  test('asks when taps and score disagree', () => {
    expect(reconcile(3, 4)).toEqual({ kind: 'ask', counted: 3, entered: 4 });
  });
});
