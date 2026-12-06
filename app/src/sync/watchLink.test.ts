import { startMessageFor } from './watchLink';

const ROUND = '3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab';
const round = { id: ROUND, course_name: 'Maple Hill', pars: [3, 3, 4], finished_at: null, live: false, shared: false };

describe('startMessageFor', () => {
  it('describes an unfinished round of our own', () => {
    expect(startMessageFor(round)).toEqual({ v: 1, t: 'start', r: ROUND, c: 'Maple Hill', p: [3, 3, 4], x: 0 });
  });

  it('sends nothing for a finished round, a round we only follow, or one shared with us', () => {
    expect(startMessageFor({ ...round, finished_at: '2026-10-04T11:00:00Z' })).toBeNull();
    expect(startMessageFor({ ...round, live: true })).toBeNull();
    expect(startMessageFor({ ...round, shared: true })).toBeNull();
  });

  it('sends nothing when the round id is not a uuid (a round from a very old version)', () => {
    expect(startMessageFor({ ...round, id: 'r1' })).toBeNull();
  });
});

describe('startMessageFor: throws', () => {
  it('asks the watch to track throws only when the player said yes', () => {
    expect(startMessageFor(round)?.x).toBe(0);
    expect(startMessageFor(round, true)?.x).toBe(1);
    expect(startMessageFor({ ...round, track_shots: true })?.x).toBe(1);
    expect(startMessageFor({ ...round, track_shots: true }, false)?.x).toBe(0);
  });
});
