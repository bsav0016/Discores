import { allChecked, parseChecked, shouldAskPar, withChecked, withHolePar } from './parsCheck';

describe('parseChecked', () => {
  it('reads the stored list, sorted', () => {
    expect(parseChecked('[3,1,2]')).toEqual([1, 2, 3]);
    expect(parseChecked('[]')).toEqual([]);
  });

  it('treats anything unreadable as nothing checked', () => {
    expect(parseChecked(null)).toEqual([]);
    expect(parseChecked('nope')).toEqual([]);
    expect(parseChecked('{"a":1}')).toEqual([]);
    expect(parseChecked('[0,-1,"2",1.5,4]')).toEqual([4]);
  });
});

describe('withChecked', () => {
  it('adds a hole once and keeps the list sorted', () => {
    expect(withChecked([1, 3], 2)).toEqual([1, 2, 3]);
    expect(withChecked([1, 2], 2)).toEqual([1, 2]);
  });
});

describe('allChecked', () => {
  it('is true only when every hole has been checked', () => {
    expect(allChecked([1, 2, 3], 3)).toBe(true);
    expect(allChecked([1, 3], 3)).toBe(false);
    expect(allChecked([1, 2, 3, 4], 3)).toBe(true);
    expect(allChecked([], 9)).toBe(false);
    expect(allChecked([], 0)).toBe(false);
  });
});

describe('withHolePar', () => {
  it('sets one hole and leaves the rest', () => {
    expect(withHolePar([3, 3, 3], 2, 4)).toEqual([3, 4, 3]);
  });

  it('takes 1 to 15 and refuses a hole that is not there or a par outside that', () => {
    expect(withHolePar([3, 3], 1, 1)).toEqual([1, 3]);
    expect(withHolePar([3, 3], 2, 15)).toEqual([3, 15]);
    expect(withHolePar([3, 3], 0, 4)).toBeNull();
    expect(withHolePar([3, 3], 3, 4)).toBeNull();
    expect(withHolePar([3, 3], 1, 16)).toBeNull();
    expect(withHolePar([3, 3], 1, 0)).toBeNull();
    expect(withHolePar([3, 3], 1, 3.5)).toBeNull();
  });
});

describe('shouldAskPar', () => {
  const base = { canEdit: true, verified: false, checked: [1], hole: 2 };

  it('asks for an unchecked hole on an unconfirmed course in the player\'s own round', () => {
    expect(shouldAskPar(base)).toBe(true);
  });

  it('does not ask again for a hole already checked, on a confirmed course, or when the player cannot edit', () => {
    expect(shouldAskPar({ ...base, hole: 1 })).toBe(false);
    expect(shouldAskPar({ ...base, verified: true })).toBe(false);
    expect(shouldAskPar({ ...base, canEdit: false })).toBe(false);
  });
});
