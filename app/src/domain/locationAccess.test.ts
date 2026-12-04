import { accessProblem, canTrack, locationAccess } from './locationAccess';

describe('locationAccess', () => {
  test('allowed with precise location', () => {
    expect(locationAccess({ granted: true, canAskAgain: true, scope: 'fine' })).toBe('precise');
    expect(locationAccess({ granted: true, canAskAgain: true })).toBe('precise');
  });
  test('allowed but only roughly', () => {
    expect(locationAccess({ granted: true, canAskAgain: true, scope: 'coarse' })).toBe('approximate');
  });
  test('not asked yet, or refused but can be asked again', () => {
    expect(locationAccess({ granted: false, canAskAgain: true, scope: 'none' })).toBe('not-asked');
  });
  test('refused for good', () => {
    expect(locationAccess({ granted: false, canAskAgain: false, scope: 'none' })).toBe('blocked');
  });
});

describe('tracking needs precise location', () => {
  test('only precise can track', () => {
    expect(canTrack('precise')).toBe(true);
    expect(canTrack('approximate')).toBe(false);
    expect(canTrack('not-asked')).toBe(false);
    expect(canTrack('blocked')).toBe(false);
  });
  test('every other state says what to do, and sends the player to Settings when only Settings can fix it', () => {
    expect(accessProblem('precise')).toBeNull();
    expect(accessProblem('approximate')).toMatchObject({ settings: true });
    expect(accessProblem('approximate')?.text).toMatch(/Precise Location/);
    expect(accessProblem('blocked')).toMatchObject({ settings: true });
    expect(accessProblem('not-asked')).toMatchObject({ settings: false });
  });
});
