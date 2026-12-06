import { useEffect, useRef } from 'react';
import { applyWatchMessages } from '@/sync/watchLink';
import { buildStartMessage } from '@/domain/watchLink';
import { sendToWatch, startWatchLink, watchLinkAvailable } from '@/native/appleWatchLink';

type WatchRound = { id: string; course_name: string; pars: number[]; finished_at: string | null };

/**
 * Scoring this round on an Apple Watch. Unlike Garmin, there's no explicit "Start on watch" step: as soon as
 * the signed-in user has their own seat in an unfinished round, it's sent to the watch automatically (the
 * watch is always this phone's own paired device, so there's no "choose your watch" friction to avoid). Once
 * started, the watch is the keeper while it's playing (see domain/watchLink.ts): its scores and its finish
 * are written here, and a watch that reconnects without this round is sent it again.
 */
export function useAppleWatch(ownerId: string | null, round: WatchRound | null, onChanged: () => void) {
  const latest = useRef({ ownerId, round, onChanged });
  latest.current = { ownerId, round, onChanged };
  const roundId = round?.id;

  useEffect(() => {
    if (!roundId || !ownerId) return;
    return startWatchLink((m) => {
      const { ownerId: owner, round: current, onChanged: changed } = latest.current;
      if (!owner || !current) return;
      if (m.t === 'hello') {
        if (m.r !== current.id) {
          const start = buildStartMessage({ id: current.id, courseName: current.course_name, pars: current.pars });
          if (start) sendToWatch(start);
        }
      } else if (m.r === current.id) {
        void applyWatchMessages(owner, current.id, [m], Math.floor(Date.now() / 1000)).then((did) => did && changed());
      }
    });
  }, [roundId, ownerId]);

  useEffect(() => {
    if (!round || round.finished_at) return;
    const start = buildStartMessage({ id: round.id, courseName: round.course_name, pars: round.pars });
    if (start) sendToWatch(start);
    // Sent once per round, not resent on score/hole changes: once started, the watch is the keeper (see
    // domain/watchLink.ts) and is corrected only by its own hello round-trip, not by phone-side edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundId]);

  return { available: watchLinkAvailable() };
}
