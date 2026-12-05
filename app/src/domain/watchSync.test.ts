import { buildWatchContext, watchTapTarget } from './watchSync';

const round = { id: 'r1', course_name: 'Maple Hill', hole_count: 18, pars: [3, 4, 3] };

describe('buildWatchContext', () => {
  it('carries the round, the viewed hole and only the given scores', () => {
    expect(buildWatchContext(round, 2, { 1: 3 })).toEqual({
      roundId: 'r1', courseName: 'Maple Hill', holeCount: 18, pars: [3, 4, 3], hole: 2, myScores: { 1: 3 },
    });
  });
});

describe('watchTapTarget', () => {
  it('applies to the hole the watch sent, not any particular phone-side hole', () => {
    expect(watchTapTarget({ roundId: 'r1', hole: 9, strokes: 4 }, { roundId: 'r1', canEditSeat: true }))
      .toEqual({ hole: 9, strokes: 4 });
  });

  it('is ignored when the message is for a different round', () => {
    expect(watchTapTarget({ roundId: 'stale', hole: 1, strokes: 3 }, { roundId: 'r1', canEditSeat: true })).toBeNull();
  });

  it('is ignored when the seat is not editable (round finished, or a live round someone else owns)', () => {
    expect(watchTapTarget({ roundId: 'r1', hole: 1, strokes: 3 }, { roundId: 'r1', canEditSeat: false })).toBeNull();
  });
});
