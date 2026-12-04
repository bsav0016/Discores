// Personal throw statistics from the player's own tracked rounds (stage 4 of #122). Pure functions.
//
// Phone GPS is a few metres off, so only lengths clearly bigger than the error count (see usableLength). Short throws cannot be
// measured, but their number is useful: a throw whose two taps are under PUTT_RANGE_M apart is counted as a putt.

import { isHoled, throwSummary, type Shot } from './shots';

/** A throw shorter than this (taps 20 m apart or less) is counted as a putt. */
export const PUTT_RANGE_M = 20;

export type TrackedRound = {
  courseName: string;
  /** The par of each hole, hole 1 first. */
  pars: number[];
  shots: Shot[];
};

export type ThrowStats = {
  /** Rounds with at least one tapped throw. */
  rounds: number;
  /** Throws with a trusted length. */
  measured: number;
  /** Average length of the first throw on holes of par 4 or more (metres), or null. */
  averageDrive: number | null;
  driveCount: number;
  /** Longest throw with a trusted length (metres), and where it was thrown. */
  longest: { meters: number; courseName: string; hole: number } | null;
  /** Average putts on fully tapped holes (holes where every throw has both taps), or null. */
  puttsPerHole: number | null;
  puttHoles: number;
};

export function computeThrowStats(rounds: TrackedRound[]): ThrowStats {
  let tracked = 0;
  let measured = 0;
  let driveSum = 0;
  let driveCount = 0;
  let longest: ThrowStats['longest'] = null;
  let puttTotal = 0;
  let puttHoles = 0;

  for (const round of rounds) {
    const holes = [...new Set(round.shots.map((s) => s.hole))];
    if (holes.length === 0) continue;
    tracked++;
    for (const hole of holes) {
      const list = throwSummary(round.shots, hole);
      list.forEach((t, i) => {
        if (t.meters === null) return;
        measured++;
        if (longest === null || t.meters > longest.meters) longest = { meters: t.meters, courseName: round.courseName, hole };
        if (i === 0 && t.kind === 'throw' && (round.pars[hole - 1] ?? 0) >= 4) {
          driveSum += t.meters;
          driveCount++;
        }
      });
      // Putts only where the whole hole was tapped, so a missed tap cannot hide or invent one.
      if (isHoled(round.shots, hole) && list.length > 0 && list.every((t) => t.kind === 'throw' && t.raw !== null)) {
        puttTotal += list.filter((t) => (t.raw as number) < PUTT_RANGE_M).length;
        puttHoles++;
      }
    }
  }

  return {
    rounds: tracked, measured,
    averageDrive: driveCount > 0 ? driveSum / driveCount : null, driveCount,
    longest,
    puttsPerHole: puttHoles > 0 ? puttTotal / puttHoles : null, puttHoles,
  };
}

/** Enough to be worth showing: a measured throw or a fully tapped hole. */
export function hasThrowStats(stats: ThrowStats): boolean {
  return stats.measured > 0 || stats.puttHoles > 0;
}
