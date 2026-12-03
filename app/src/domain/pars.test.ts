import { DEFAULT_PAR, highestScoredHole, parseTypedPar, parsError, samePars, withHoleCount } from './pars';

describe('highestScoredHole', () => {
  it('is the highest hole any player has scored, or 0', () => {
    expect(highestScoredHole([])).toBe(0);
    expect(highestScoredHole([{}, {}])).toBe(0);
    expect(highestScoredHole([{ 1: 3, 4: 5 }, { 2: 4 }])).toBe(4);
  });
});

describe('parsError', () => {
  it('accepts 1 to 36 holes of par 1 to 15', () => {
    expect(parsError([3], 0)).toBeNull();
    expect(parsError([1, 15, 7], 0)).toBeNull();
    expect(parsError([2, 3, 4, 5, 6], 5)).toBeNull();
    expect(parsError(Array(36).fill(3), 0)).toBeNull();
  });

  it('refuses a wrong number of holes or a par out of range', () => {
    expect(parsError([], 0)).toMatch(/1 to 36/);
    expect(parsError(Array(37).fill(3), 0)).toMatch(/1 to 36/);
    expect(parsError([3, 0], 0)).toMatch(/between 1 and 15/);
    expect(parsError([3, 16], 0)).toMatch(/between 1 and 15/);
    expect(parsError([3, 3.5], 0)).toMatch(/between 1 and 15/);
  });

  it('refuses to cut below a hole that has a score', () => {
    expect(parsError([3, 3], 3)).toMatch(/Hole 3 already has a score/);
    expect(parsError([3, 3, 3], 3)).toBeNull();
  });
});

describe('withHoleCount', () => {
  it('adds par 3 holes at the end and removes holes from the end', () => {
    expect(withHoleCount([4, 5], 4)).toEqual([4, 5, DEFAULT_PAR, DEFAULT_PAR]);
    expect(withHoleCount([4, 5, 3, 3], 2)).toEqual([4, 5]);
  });

  it('keeps the count within 1 to 36', () => {
    expect(withHoleCount([4, 5], 0)).toEqual([4]);
    expect(withHoleCount([4], 99)).toHaveLength(36);
  });
});

describe('samePars', () => {
  it('compares hole by hole', () => {
    expect(samePars([3, 4], [3, 4])).toBe(true);
    expect(samePars([3, 4], [3, 5])).toBe(false);
    expect(samePars([3, 4], [3])).toBe(false);
  });
});

describe('parseTypedPar', () => {
  it('takes a whole number from 1 to 15', () => {
    expect(parseTypedPar('1')).toBe(1);
    expect(parseTypedPar(' 7 ')).toBe(7);
    expect(parseTypedPar('15')).toBe(15);
  });

  it('refuses empty, zero, too big, and anything that is not plain digits', () => {
    expect(parseTypedPar('')).toBeNull();
    expect(parseTypedPar('0')).toBeNull();
    expect(parseTypedPar('16')).toBeNull();
    expect(parseTypedPar('007')).toBeNull();
    expect(parseTypedPar('3.5')).toBeNull();
    expect(parseTypedPar('-2')).toBeNull();
    expect(parseTypedPar('x')).toBeNull();
  });
});
