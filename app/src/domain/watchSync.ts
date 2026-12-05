// Pure logic for the phone <-> watch sync (issue #147). The round screen wires these to WatchConnectivity
// (modules/watch-connectivity); kept separate and pure so the one rule that's easy to get wrong — a tap
// from the watch targets whichever hole the WATCH is showing, not whatever hole the phone currently has
// open — is tested without React.
import type { RoundRow } from '@/db/local';
import type { ScoreMap } from './scoring';

export type WatchContext = {
  roundId: string;
  courseName: string;
  holeCount: number;
  pars: number[];
  hole: number;
  myScores: ScoreMap;
};

export type WatchMessage = { roundId: string; hole: number; strokes: number };

/** What to send the watch: the signed-in user's own seat only, for whichever hole the phone has open. */
export function buildWatchContext(
  round: Pick<RoundRow, 'id' | 'course_name' | 'hole_count' | 'pars'>,
  hole: number,
  myScores: ScoreMap,
): WatchContext {
  return { roundId: round.id, courseName: round.course_name, holeCount: round.hole_count, pars: round.pars, hole, myScores };
}

/**
 * Whether a message from the watch should be written, and to which hole. Returns null if it doesn't apply:
 * wrong round (stale message from a round that's since changed) or the seat isn't editable right now (the
 * round finished, or it's someone else's live round, since a watch tap is still just that seat's write).
 * The returned hole is always `message.hole` — never the phone's own currently-displayed hole.
 */
export function watchTapTarget(
  message: WatchMessage,
  current: { roundId: string; canEditSeat: boolean },
): { hole: number; strokes: number } | null {
  if (message.roundId !== current.roundId || !current.canEditSeat) return null;
  return { hole: message.hole, strokes: message.strokes };
}
