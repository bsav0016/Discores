import {
  buildStartMessage,
  buildSyncMessage,
  parseWatchMessage,
  planWatchMessages,
  WATCH_NAME_LENGTH,
  type ScoreMessage,
  type WatchRoundState,
} from './watchLink';

const ROUND = '3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab';
const OTHER = '99999999-5d4a-4e6b-9a7c-0123456789ab';
const NOW = 1_800_000_000; // seconds; the phone's clock in these tests
const at = (offset: number) => NOW + offset;
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

const score = (h: number, s: number, when: number, r = ROUND): ScoreMessage => ({ v: 1, t: 'score', r, h, s, at: when });

const state = (over: Partial<WatchRoundState> = {}): WatchRoundState => ({
  roundId: ROUND,
  holeCount: 18,
  finished: false,
  seatId: 'seat-1',
  scores: {},
  trackShots: false,
  lastShotAt: {},
  ...over,
});

describe('parseWatchMessage', () => {
  it('accepts a score, a finish and a hello', () => {
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 7, s: 4, at: at(-5) }, NOW)).toEqual(score(7, 4, at(-5)));
    expect(parseWatchMessage({ v: 1, t: 'finish', r: ROUND, at: at(-5) }, NOW)).toEqual({ v: 1, t: 'finish', r: ROUND, at: at(-5) });
    expect(parseWatchMessage({ v: 1, t: 'hello', r: ROUND }, NOW)).toEqual({ v: 1, t: 'hello', r: ROUND });
    expect(parseWatchMessage({ v: 1, t: 'hello', r: null }, NOW)).toEqual({ v: 1, t: 'hello', r: null });
    expect(parseWatchMessage({ v: 1, t: 'hello' }, NOW)).toEqual({ v: 1, t: 'hello', r: null });
  });

  it('ignores extra fields instead of passing them on', () => {
    const m = parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 3, at: at(0), evil: '<script>' }, NOW);
    expect(m).toEqual(score(1, 3, at(0)));
  });

  it('refuses anything that is not an object of ours, without throwing', () => {
    for (const bad of [null, undefined, 5, 'score', [], [1, 2], true, () => 1]) {
      expect(parseWatchMessage(bad, NOW)).toBeNull();
    }
  });

  it('refuses another protocol version or an unknown type', () => {
    expect(parseWatchMessage({ v: 2, t: 'score', r: ROUND, h: 1, s: 3, at: at(0) }, NOW)).toBeNull();
    expect(parseWatchMessage({ t: 'score', r: ROUND, h: 1, s: 3, at: at(0) }, NOW)).toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'start', r: ROUND, c: 'x', p: [3] }, NOW)).toBeNull(); // only the phone sends start
    expect(parseWatchMessage({ v: 1, t: 'delete', r: ROUND }, NOW)).toBeNull();
  });

  it('refuses a round id that is not a uuid', () => {
    for (const r of ['', 'abc', 5, null, `${ROUND}x`, '3f2b8c1e-5d4a-4e6b-9a7c-0123456789a', "'; drop table rounds;--"]) {
      expect(parseWatchMessage({ v: 1, t: 'score', r, h: 1, s: 3, at: at(0) }, NOW)).toBeNull();
      expect(parseWatchMessage({ v: 1, t: 'finish', r, at: at(0) }, NOW)).toBeNull();
    }
    expect(parseWatchMessage({ v: 1, t: 'hello', r: 'nope' }, NOW)).toBeNull();
  });

  it('refuses a hole outside 1 to 36 and strokes outside 1 to 30', () => {
    for (const h of [0, -1, 37, 1.5, '7', null, NaN]) expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h, s: 3, at: at(0) }, NOW)).toBeNull();
    for (const s of [0, -1, 31, 2.5, '4', null, NaN, Infinity]) expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s, at: at(0) }, NOW)).toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 36, s: 30, at: at(0) }, NOW)).not.toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 1, at: at(0) }, NOW)).not.toBeNull();
  });

  it('refuses a time before 2020 (a watch clock that was never set) or more than a day ahead', () => {
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 3, at: 1_000_000 }, NOW)).toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 3, at: 0 }, NOW)).toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 3, at: at(2 * 24 * 3600) }, NOW)).toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 3, at: at(3600) }, NOW)).not.toBeNull(); // an hour fast is fine
    expect(parseWatchMessage({ v: 1, t: 'score', r: ROUND, h: 1, s: 3, at: 'now' }, NOW)).toBeNull();
    expect(parseWatchMessage({ v: 1, t: 'finish', r: ROUND, at: 1.5 }, NOW)).toBeNull();
  });
});

describe('parseWatchMessage: shot', () => {
  const shot = (over: Record<string, unknown> = {}) => ({ v: 1, t: 'shot', r: ROUND, h: 3, k: 'throw', la: 40.5, lo: -105.2, ac: 6.5, at: at(-5), ...over });

  it('accepts a throw with a position, and a penalty or missed throw without one', () => {
    expect(parseWatchMessage(shot(), NOW)).toEqual(shot());
    expect(parseWatchMessage(shot({ k: 'holed', ac: null }), NOW)).toMatchObject({ k: 'holed', ac: null });
    expect(parseWatchMessage(shot({ k: 'penalty', la: 91, lo: 999, ac: 'x' }), NOW)).toEqual(shot({ k: 'penalty', la: null, lo: null, ac: null }));
    expect(parseWatchMessage(shot({ k: 'unknown', la: undefined, lo: undefined, ac: undefined }), NOW)).toMatchObject({ k: 'unknown', la: null });
  });

  it('refuses a throw or holed tap without a real position, and any other field that is wrong', () => {
    for (const bad of [
      { la: null }, { lo: null }, { la: 91 }, { la: -91 }, { lo: 181 }, { lo: -181 }, { la: NaN }, { la: '40' }, { ac: -1 }, { ac: 20000 }, { ac: '5' },
      { k: 'drive' }, { k: undefined }, { h: 0 }, { h: 37 }, { h: 1.5 }, { r: 'nope' }, { at: 1000 }, { at: at(3 * 24 * 3600) },
    ]) {
      expect(parseWatchMessage(shot(bad), NOW)).toBeNull();
    }
    expect(parseWatchMessage(shot({ k: 'holed', la: null }), NOW)).toBeNull();
  });
});

describe('buildStartMessage', () => {
  const round = { id: ROUND, courseName: 'Maple Hill', pars: [3, 3, 4] };

  it('carries the round id, the course name and the pars', () => {
    expect(buildStartMessage(round)).toEqual({ v: 1, t: 'start', r: ROUND, c: 'Maple Hill', p: [3, 3, 4], x: 0 });
  });

  it('says whether the player agreed to track throws, off unless asked for', () => {
    expect(buildStartMessage({ ...round, trackThrows: true })?.x).toBe(1);
    expect(buildStartMessage({ ...round, trackThrows: false })?.x).toBe(0);
  });

  it('shortens a long name for the small screen and tidies spaces', () => {
    const m = buildStartMessage({ ...round, courseName: `  Maple   Hill ${'x'.repeat(60)}` });
    expect(m?.c.length).toBeLessThanOrEqual(WATCH_NAME_LENGTH);
    expect(m?.c.startsWith('Maple Hill xxx')).toBe(true);
    expect(m?.c).toBe(m?.c.trim());
  });

  it('uses "Round" when the name is empty', () => {
    expect(buildStartMessage({ ...round, courseName: '   ' })?.c).toBe('Round');
  });

  it('does not share the pars array with the round', () => {
    const m = buildStartMessage(round);
    m?.p.push(9);
    expect(round.pars).toEqual([3, 3, 4]);
  });

  it('refuses a round that cannot be shown: a bad id, no holes, too many holes, a par out of range', () => {
    expect(buildStartMessage({ ...round, id: 'not-a-uuid' })).toBeNull();
    expect(buildStartMessage({ ...round, pars: [] })).toBeNull();
    expect(buildStartMessage({ ...round, pars: new Array(37).fill(3) })).toBeNull();
    expect(buildStartMessage({ ...round, pars: [3, 0, 4] })).toBeNull();
    expect(buildStartMessage({ ...round, pars: [3, 16, 4] })).toBeNull();
    expect(buildStartMessage({ ...round, pars: [3, 2.5, 4] })).toBeNull();
  });
});

describe('unshot (a throw taken back on the watch)', () => {
  const unshot = (h: number, when: number, r = ROUND) => ({ v: 1, t: 'unshot', r, h, at: when }) as const;
  const shot = (h: number, when: number) => ({ v: 1, t: 'shot', r: ROUND, h, k: 'throw', la: 40.5, lo: -105.2, ac: 5, at: when }) as const;
  const tracking = (over: Partial<WatchRoundState> = {}) => state({ trackShots: true, ...over });

  it('is parsed with the same checks as the other messages', () => {
    expect(parseWatchMessage(unshot(3, at(-5)), NOW)).toEqual(unshot(3, at(-5)));
    for (const bad of [unshot(0, at(-5)), unshot(37, at(-5)), unshot(1, 5), unshot(1, at(-5), 'nope'), { v: 1, t: 'unshot', r: ROUND, h: 1 }]) {
      expect(parseWatchMessage(bad, NOW)).toBeNull();
    }
  });

  it('removes the stored throw taken at that time, and only that one', () => {
    const allShotAt = { 1: [iso(at(-50)), iso(at(-20))] };
    const plan = planWatchMessages(tracking({ allShotAt, lastShotAt: { 1: iso(at(-20)) } }), [unshot(1, at(-20))], NOW);
    expect(plan).toEqual([{ kind: 'unshot', hole: 1, at: iso(at(-20)) }]);
  });

  it('does nothing for a throw that is not stored, or when throws are not being tracked', () => {
    expect(planWatchMessages(tracking({ allShotAt: { 1: [iso(at(-50))] } }), [unshot(1, at(-20))], NOW)).toEqual([]);
    expect(planWatchMessages(state({ allShotAt: { 1: [iso(at(-20))] } }), [unshot(1, at(-20))], NOW)).toEqual([]);
  });

  it('cancels out a throw and its undo that arrive together', () => {
    expect(planWatchMessages(tracking(), [shot(1, at(-20)), unshot(1, at(-20))], NOW)).toEqual([]);
  });
});

describe('planWatchMessages: shots', () => {
  const shot = (h: number, when: number, k: 'throw' | 'holed' = 'throw', r = ROUND) =>
    ({ v: 1, t: 'shot', r, h, k, la: 40.5, lo: -105.2, ac: 5, at: when }) as const;
  const tracking = (over: Partial<WatchRoundState> = {}) => state({ trackShots: true, ...over });

  it('ignores throw positions unless the player agreed to track throws on the phone', () => {
    expect(planWatchMessages(state(), [shot(1, at(-10))], NOW)).toEqual([]);
  });

  it('turns throws into actions, oldest first, with the time they were taken', () => {
    const plan = planWatchMessages(tracking(), [shot(1, at(-5), 'holed'), shot(1, at(-50))], NOW);
    expect(plan).toEqual([
      { kind: 'shot', hole: 1, shotKind: 'throw', position: { lat: 40.5, lng: -105.2, accuracy: 5 }, at: iso(at(-50)) },
      { kind: 'shot', hole: 1, shotKind: 'holed', position: { lat: 40.5, lng: -105.2, accuracy: 5 }, at: iso(at(-5)) },
    ]);
  });

  it('skips a throw that is already stored or older than the newest one stored (so a replay changes nothing)', () => {
    const lastShotAt = { 1: iso(at(-30)) };
    expect(planWatchMessages(tracking({ lastShotAt }), [shot(1, at(-30)), shot(1, at(-60))], NOW)).toEqual([]);
    expect(planWatchMessages(tracking({ lastShotAt }), [shot(1, at(-20)), shot(2, at(-60))], NOW)).toHaveLength(2);
  });

  it('ignores another round, a hole past the end, and a finished round', () => {
    expect(planWatchMessages(tracking(), [shot(1, at(-5), 'throw', OTHER), shot(19, at(-5))], NOW)).toEqual([]);
    expect(planWatchMessages(tracking({ finished: true }), [shot(1, at(-5))], NOW)).toEqual([]);
  });

  it('holds a throw time ahead of the phone clock back to the phone clock', () => {
    const plan = planWatchMessages(tracking(), [shot(1, at(1800))], NOW);
    expect(plan[0]).toMatchObject({ at: iso(NOW) });
  });
});

describe('planWatchMessages', () => {
  it('turns scores into actions, hole by hole in order, with the time the player set them', () => {
    const plan = planWatchMessages(state(), [score(5, 3, at(-10)), score(2, 4, at(-20))], NOW);
    expect(plan).toEqual([
      { kind: 'score', seatId: 'seat-1', hole: 2, strokes: 4, at: iso(at(-20)) },
      { kind: 'score', seatId: 'seat-1', hole: 5, strokes: 3, at: iso(at(-10)) },
    ]);
  });

  it('uses only the newest score for a hole, whatever order the messages arrive in', () => {
    const plan = planWatchMessages(state(), [score(1, 5, at(-10)), score(1, 3, at(-30)), score(1, 4, at(-20))], NOW);
    expect(plan).toEqual([{ kind: 'score', seatId: 'seat-1', hole: 1, strokes: 5, at: iso(at(-10)) }]);
  });

  it('does nothing for a score that is not newer than the one already on the phone (a late retry, a duplicate)', () => {
    const scores = { 1: { strokes: 4, updatedAt: iso(at(-10)) } };
    expect(planWatchMessages(state({ scores }), [score(1, 3, at(-10))], NOW)).toEqual([]); // the same moment: already applied
    expect(planWatchMessages(state({ scores }), [score(1, 3, at(-60))], NOW)).toEqual([]); // older: the phone edit wins
    expect(planWatchMessages(state({ scores }), [score(1, 3, at(-5))], NOW)).toHaveLength(1); // newer: the watch edit wins
  });

  it('is safe to run twice: the second time nothing is left to do', () => {
    const messages = [score(1, 4, at(-30)), score(2, 3, at(-20))];
    const first = planWatchMessages(state(), messages, NOW);
    const scores = Object.fromEntries(first.flatMap((a) => (a.kind === 'score' ? [[a.hole, { strokes: a.strokes, updatedAt: a.at }]] : [])));
    expect(planWatchMessages(state({ scores }), messages, NOW)).toEqual([]);
  });

  it('ignores messages about another round', () => {
    expect(planWatchMessages(state(), [score(1, 4, at(-10), OTHER), { v: 1, t: 'finish', r: OTHER, at: at(-5) }], NOW)).toEqual([]);
  });

  it('ignores a hole past the end of the round', () => {
    expect(planWatchMessages(state({ holeCount: 9 }), [score(10, 4, at(-10)), score(9, 4, at(-10))], NOW)).toEqual([
      { kind: 'score', seatId: 'seat-1', hole: 9, strokes: 4, at: iso(at(-10)) },
    ]);
  });

  it('leaves a finished round alone', () => {
    expect(planWatchMessages(state({ finished: true }), [score(1, 4, at(-10)), { v: 1, t: 'finish', r: ROUND, at: at(-5) }], NOW)).toEqual([]);
  });

  it('does nothing when the phone has no owner seat for the round (someone else\'s round)', () => {
    expect(planWatchMessages(state({ seatId: null }), [score(1, 4, at(-10))], NOW)).toEqual([]);
  });

  it('finishes the round once, using the earliest finish, after the scores', () => {
    const plan = planWatchMessages(
      state(),
      [{ v: 1, t: 'finish', r: ROUND, at: at(-5) }, score(1, 4, at(-30)), { v: 1, t: 'finish', r: ROUND, at: at(-50) }],
      NOW,
    );
    expect(plan.map((a) => a.kind)).toEqual(['score', 'finish']);
    expect(plan[1]).toEqual({ kind: 'finish', at: iso(at(-50)) });
  });

  it('holds a time ahead of the phone\'s clock back to the phone\'s clock', () => {
    const plan = planWatchMessages(state(), [score(1, 4, at(1800)), { v: 1, t: 'finish', r: ROUND, at: at(1800) }], NOW);
    expect(plan).toEqual([
      { kind: 'score', seatId: 'seat-1', hole: 1, strokes: 4, at: iso(NOW) },
      { kind: 'finish', at: iso(NOW) },
    ]);
  });

  it('ignores hello messages', () => {
    expect(planWatchMessages(state(), [{ v: 1, t: 'hello', r: ROUND }], NOW)).toEqual([]);
  });
});

describe('buildSyncMessage', () => {
  it('asks the watch to send a round again', () => {
    expect(buildSyncMessage(ROUND)).toEqual({ v: 1, t: 'sync', r: ROUND });
  });

  it('sends nothing for an id the watch cannot know', () => {
    expect(buildSyncMessage('r1')).toBeNull();
  });
});
