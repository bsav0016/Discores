import type { Shot } from './shots';
import { computeThrowStats, hasThrowStats, type TrackedRound } from './throwStats';

// 0.001 degrees of latitude is about 111 m; 0.0001 about 11 m.
const at = (hole: number, seq: number, kind: Shot['kind'], lat: number | null): Shot => ({
  hole, seq, kind, lat, lng: lat === null ? null : 0, accuracy_m: 4, taken_at: '2026-12-04T10:00:00Z',
});

// Hole 1 (par 4): drive 222 m, approach 111 m, putt 11 m, holed.
const hole1 = [at(1, 1, 'throw', 0), at(1, 2, 'throw', 0.002), at(1, 3, 'throw', 0.003), at(1, 4, 'holed', 0.0031)];
// Hole 2 (par 3): tee throw 111 m, then a putt 11 m.
const hole2 = [at(2, 1, 'throw', 0), at(2, 2, 'throw', 0.001), at(2, 3, 'holed', 0.0011)];

const round = (shots: Shot[], pars = [4, 3], courseName = 'Maple Hill'): TrackedRound => ({ courseName, pars, shots });

describe('computeThrowStats', () => {
  it('has nothing for no rounds or rounds without taps', () => {
    const stats = computeThrowStats([round([])]);
    expect(stats).toMatchObject({ rounds: 0, measured: 0, averageDrive: null, longest: null, puttsPerHole: null });
    expect(hasThrowStats(stats)).toBe(false);
  });

  it('measures throws, the drive on par 4+ holes and the longest throw', () => {
    const stats = computeThrowStats([round([...hole1, ...hole2])]);
    expect(stats.rounds).toBe(1);
    expect(stats.measured).toBe(3); // 222, 111 and the par 3 tee throw 111; the 11 m putts are too short to trust
    expect(stats.averageDrive).toBeCloseTo(222.4, 0); // the par 3 tee throw is not a drive
    expect(stats.driveCount).toBe(1);
    expect(stats.longest).toMatchObject({ courseName: 'Maple Hill', hole: 1 });
    expect(stats.longest?.meters).toBeCloseTo(222.4, 0);
    expect(hasThrowStats(stats)).toBe(true);
  });

  it('counts a short throw as a putt, over holes that were fully tapped', () => {
    const stats = computeThrowStats([round([...hole1, ...hole2])]);
    expect(stats.puttHoles).toBe(2);
    expect(stats.puttsPerHole).toBe(1);
  });

  it('leaves out of the putt average a hole with a missed tap or a penalty', () => {
    const missed = [at(1, 1, 'throw', 0), at(1, 2, 'unknown', null), at(1, 3, 'throw', 0.003), at(1, 4, 'holed', 0.0031)];
    const stats = computeThrowStats([round(missed)]);
    expect(stats.puttHoles).toBe(0);
    expect(stats.puttsPerHole).toBeNull();
  });

  it('leaves out of the putt average a hole that was never holed', () => {
    const stats = computeThrowStats([round([at(1, 1, 'throw', 0), at(1, 2, 'throw', 0.0001)])]);
    expect(stats.puttHoles).toBe(0);
  });

  it('averages the drive across rounds and picks the longest throw anywhere', () => {
    const far = [at(1, 1, 'throw', 0), at(1, 2, 'holed', 0.004)]; // 445 m
    const stats = computeThrowStats([round(hole1), round(far, [5], 'Pine Ridge')]);
    expect(stats.rounds).toBe(2);
    expect(stats.driveCount).toBe(2);
    expect(stats.averageDrive).toBeCloseTo((222.4 + 444.8) / 2, 0);
    expect(stats.longest).toMatchObject({ courseName: 'Pine Ridge', hole: 1 });
  });

  it('does not count a drive on a hole whose first stroke was a missed tap', () => {
    const stats = computeThrowStats([round([at(1, 1, 'unknown', null), at(1, 2, 'throw', 0.001), at(1, 3, 'holed', 0.003)])]);
    expect(stats.driveCount).toBe(0);
    expect(stats.measured).toBe(1);
  });
});
