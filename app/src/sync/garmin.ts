// The phone side of the Garmin watch link, between the native module and the database. The rules for what a watch message
// means are in domain/watchLink.ts; this file only reads what the phone holds, asks those rules what to do, and does it.

import { applyWatchActions, getWatchRoundState } from '@/db/local';
import { buildStartMessage, planWatchMessages, type WatchMessage } from '@/domain/watchLink';

/** Applies watch messages for one round. True when the phone's data changed. Safe to repeat: the same messages change nothing twice. */
export async function applyWatchMessages(ownerId: string, roundId: string, messages: WatchMessage[], nowSeconds: number): Promise<boolean> {
  const state = await getWatchRoundState(ownerId, roundId);
  if (!state) return false;
  const actions = planWatchMessages(state, messages, nowSeconds);
  if (actions.length === 0) return false;
  await applyWatchActions(roundId, actions, state.live);
  return true;
}

/** The message that puts this round on the watch, or null when the round is not one the watch can score (finished, followed, too long). */
export function startMessageFor(
  round: { id: string; course_name: string; pars: number[]; finished_at: string | null; live: boolean; shared: boolean; track_shots?: boolean },
  trackThrows: boolean = !!round.track_shots,
) {
  if (round.finished_at || round.live || round.shared) return null;
  return buildStartMessage({ id: round.id, courseName: round.course_name, pars: round.pars, trackThrows });
}
