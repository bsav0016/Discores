import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { setTrackShots } from '@/db/local';
import { applyWatchMessages, startMessageFor } from '@/sync/garmin';
import { chooseWatch, sendToWatch, startWatchLink, watchLinkAvailable } from '@/native/garminLink';

type WatchRound = { track_shots?: boolean; id: string; course_name: string; pars: number[]; finished_at: string | null; live: boolean; shared: boolean };

/**
 * Scoring this round on a Garmin watch. `startOnWatch` sends the round to the watch (the first time it first opens Garmin
 * Connect so the player can choose the watch). While the round is on the watch, its scores and its finish are written
 * to the round, and a watch that reconnects is sent the round again. Nothing happens in builds without the watch link.
 */
export function useGarminWatch(ownerId: string | null, round: WatchRound | null, onChanged: () => void) {
  const [onWatch, setOnWatch] = useState(false);
  const latest = useRef({ ownerId, round, onChanged, onWatch });
  latest.current = { ownerId, round, onChanged, onWatch };
  const roundId = round?.id;

  useEffect(() => {
    if (!roundId || !ownerId) return;
    return startWatchLink(
      (m) => {
        const { ownerId: owner, round: current, onChanged: changed, onWatch: active } = latest.current;
        if (!owner || !current) return;
        if (m.t === 'hello') {
          // A watch that has just connected, or restarted, without this round: send it again.
          const start = active && m.r !== current.id ? startMessageFor(current) : null;
          if (start) void sendToWatch(start);
        } else if (m.r === current.id) {
          void applyWatchMessages(owner, current.id, [m], Math.floor(Date.now() / 1000)).then((did) => did && changed());
        }
      },
      (connected) => {
        const { round: current, onWatch: active } = latest.current;
        const start = connected && active && current ? startMessageFor(current) : null;
        if (start) void sendToWatch(start);
      },
    );
  }, [roundId, ownerId]);

  /** Asked every round, and "No" unless the player says yes: the watch then records where each throw starts, from its GPS. */
  const askToTrack = useCallback((): Promise<boolean> => {
    if (round?.track_shots) return Promise.resolve(true); // already agreed for this round on the phone
    return new Promise((resolve) => {
      Alert.alert(
        'Track your throws on the watch?',
        'Your watch reads its position when you tap Throw and Holed, to measure how far each throw goes. The positions are saved with the round like throws tracked on the phone: private to you.',
        [
          { text: 'No', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Yes, track throws', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
  }, [round]);

  const startOnWatch = useCallback(async () => {
    if (!round || !startMessageFor(round)) return;
    const track = await askToTrack();
    const start = startMessageFor(round, track);
    if (!start) return;
    const result = await sendToWatch(start);
    if (result === 'sent') {
      if (track !== !!round.track_shots) await setTrackShots(round.id, track);
      onChanged();
      setOnWatch(true);
    } else if (result === 'no-watch') {
      chooseWatch();
      Alert.alert('Choose your watch', 'Garmin Connect opens so you can pick your watch. Come back to Discores afterwards and tap Start on watch again.');
    } else {
      Alert.alert('Could not reach your watch', 'Check that it is nearby, that Bluetooth is on, and that the Discores watch app is installed and open.');
    }
  }, [round, askToTrack, onChanged]);

  return { available: watchLinkAvailable(), onWatch, startOnWatch };
}
