import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { addShot, setTrackShots, undoLastShot } from '@/db/local';
import {
  formatDistance, isHoled, longestThrow, reconcile, strokesOnHole, throwSummary, unitForRegion, type DistanceUnit, type Shot,
} from '@/domain/shots';
import { currentPosition, ensureLocationPermission } from '@/lib/position';
import { Button, Card, colors, s } from '@/lib/ui';

function deviceUnit(): DistanceUnit {
  try {
    return unitForRegion(new Intl.NumberFormat().resolvedOptions().locale.split('-')[1]?.toUpperCase());
  } catch {
    return 'm';
  }
}

type Props = {
  roundId: string;
  hole: number;
  holeCount: number;
  /** Throw tracking is turned on for this round. */
  tracking: boolean;
  shots: Shot[];
  /** The strokes entered for this player on this hole, if any. */
  entered: number | undefined;
  /** Writes the score for this hole (the same way the stepper does). */
  setStrokes: (strokes: number) => Promise<void>;
  onNextHole: () => void;
  /** Re-read the shots and the round after a change. */
  onChange: () => Promise<void>;
};

/**
 * The player's own throw tracking for one hole. A "Throw" tap records where they stand as they start a throw; "Holed" at
 * the basket ends the hole. It is for the person scoring the round only: other players' scores are still entered with
 * the steppers. Positions stay on this phone.
 */
export function ShotTracker({ roundId, hole, holeCount, tracking, shots, entered, setStrokes, onNextHole, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const unit = deviceUnit();

  async function turnOn() {
    if (!(await ensureLocationPermission())) {
      Alert.alert(
        'Location is off',
        'Throw tracking needs your location while Discores is open. You can turn it on in your phone settings. Scores work without it.');
      return;
    }
    await setTrackShots(roundId, true);
    await onChange();
  }

  async function turnOff() {
    await setTrackShots(roundId, false);
    await onChange();
  }

  if (!tracking) {
    return (
      <Card style={{ gap: 8 }}>
        <Text style={s.label}>TRACK MY THROWS</Text>
        <Text style={s.muted}>
          Optional. Tap at the start of each throw to see how far each one went. Your position is read only when you tap and stays on this phone.
        </Text>
        <Button title="Track my throws" variant="soft" onPress={() => void turnOn()} />
      </Card>
    );
  }

  const throws = strokesOnHole(shots, hole);
  const holed = isHoled(shots, hole);
  const summary = throwSummary(shots, hole);
  const longest = longestThrow(shots, holeCount);

  // Runs one action at a time, so a double tap does not record two throws.
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await task();
      await onChange();
    } finally {
      setBusy(false);
    }
  }

  const note = (text: string) => Alert.alert('No position', text);

  const throwNow = () => run(async () => {
    const position = await currentPosition();
    if (!position) {
      await addShot(roundId, hole, 'unknown', null, new Date().toISOString());
      note('Could not read your position, so this throw is counted without a length.');
      return;
    }
    await addShot(roundId, hole, 'throw', position, new Date().toISOString());
  });

  const missedOne = () => run(() => addShot(roundId, hole, 'unknown', null, new Date().toISOString()));
  const penalty = () => run(() => addShot(roundId, hole, 'penalty', null, new Date().toISOString()));
  const undo = () => run(() => undoLastShot(roundId, hole));

  const holedNow = () => run(async () => {
    const position = await currentPosition();
    const finish = async () => {
      await addShot(roundId, hole, 'holed', position, new Date().toISOString());
      if (!position) note('Could not read your position at the basket, so the last throw has no length.');
    };
    const check = reconcile(throws, entered);
    if (check.kind === 'ok') return finish();
    if (check.kind === 'set-score') {
      await setStrokes(check.strokes);
      return finish();
    }
    // The score entered and the throws tapped disagree: the player says which is right.
    const { counted, entered: scored } = check;
    await new Promise<void>((resolve) => {
      const useTaps = async () => { await setStrokes(counted); await finish(); resolve(); };
      const keepScore = async () => {
        // A higher score means throws that were not tapped: add them as throws with no position.
        for (let i = counted; i < scored; i++) await addShot(roundId, hole, 'unknown', null, new Date().toISOString());
        await finish();
        resolve();
      };
      Alert.alert(
        'Throws and score differ',
        `You tapped ${counted} throw${counted === 1 ? '' : 's'}, but the score for this hole is ${scored}. Which is right?`,
        [
          { text: `${counted} throw${counted === 1 ? '' : 's'}`, onPress: () => void useTaps() },
          { text: `Keep ${scored}`, onPress: () => void keepScore() },
        ],
        { cancelable: false });
    });
  });

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={s.label}>MY THROWS · HOLE {hole}</Text>
        {longest !== null && <Text style={s.muted}>Longest {formatDistance(longest, unit)}</Text>}
      </View>

      {summary.length === 0 && !holed && <Text style={s.muted}>Tap Throw as you start each throw.</Text>}
      {summary.map((t) => (
        <View key={t.n} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={s.body}>
            {t.kind === 'penalty' ? 'Penalty' : t.kind === 'unknown' ? `Throw ${t.n} (missed tap)` : `Throw ${t.n}`}
          </Text>
          <Text style={[s.body, { fontWeight: '700' }]}>
            {t.meters !== null ? `~${formatDistance(t.meters, unit)}` : ''}
          </Text>
        </View>
      ))}

      {holed ? (
        <>
          <Text style={[s.body, { fontWeight: '700', color: colors.brandDark }]}>
            Holed in {throws} throw{throws === 1 ? '' : 's'}
          </Text>
          {hole < holeCount && <Button title={`Next hole`} onPress={onNextHole} />}
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={`Throw ${throws + 1}`} onPress={() => void throwNow()} disabled={busy} style={{ flex: 1 }} />
          <Button title="Holed" variant="soft" onPress={() => void holedNow()} disabled={busy || throws === 0} style={{ flex: 1 }} />
        </View>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'center' }}>
        {!holed && <SmallLink label="I missed a throw" onPress={() => void missedOne()} />}
        {!holed && <SmallLink label="Penalty" onPress={() => void penalty()} />}
        {(summary.length > 0 || holed) && <SmallLink label="Undo last" onPress={() => void undo()} />}
        <SmallLink label="Turn off" onPress={() => void turnOff()} />
      </View>
    </Card>
  );
}

function SmallLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
      <Text style={{ color: colors.brand, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}
