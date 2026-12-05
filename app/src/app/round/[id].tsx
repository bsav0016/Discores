import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { getSeatStatus, myFriendCode, type SeatStatus } from '@/sync/social';
import {
  deleteRound, finishRound, getRound, isLayoutVerified, listShots, markHoleChecked, setHolePar, setLiveScore, setRoundPars, setScore, type RoundDetail,
} from '@/db/local';
import { canEditSeat, isLiveRound, liveBanner } from '@/domain/liveRound';
import { inviteMessage, roundShareMessage } from '@/domain/share';
import { inviteLink } from '@/lib/invite';
import { highestScoredHole } from '@/domain/pars';
import { shouldAskPar } from '@/domain/parsCheck';
import {
  clampStrokes, formatRelative, isComplete, relativeToPar, totalStrokes,
} from '@/domain/scoring';
import { useAuth } from '@/lib/auth';
import { maybeAskForReview } from '@/lib/reviewPrompt';
import { ParCheck } from '@/lib/ParCheck';
import { RoundParsEditor } from '@/lib/RoundParsEditor';
import { ShotTracker } from '@/lib/ShotTracker';
import type { Shot } from '@/domain/shots';
import { useGarminWatch } from '@/lib/useGarminWatch';
import { Badge, Button, Card, colors, radius, s } from '@/lib/ui';
import { activateWatchSync, onWatchMessage, sendRoundToWatch } from 'watch-connectivity';
import { buildWatchContext, watchTapTarget, type WatchMessage } from '@/domain/watchSync';

/** How often a round in progress with other people refreshes while its screen is open. */
const LIVE_REFRESH_MS = 30_000;

export default function RoundScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { ownerId, guest, sync, pushSoon, syncTick } = useAuth();
  const [round, setRound] = useState<RoundDetail | null>(null);
  const [hole, setHole] = useState(1);
  const [editingPars, setEditingPars] = useState(false);
  const [layoutVerified, setLayoutVerified] = useState(true);

  const [shots, setShots] = useState<Shot[]>([]);

  const reload = useCallback(async () => {
    setRound(await getRound(id));
    setShots(await listShots(id));
  }, [id]);
  const layoutId = round?.layout_id;
  useEffect(() => {
    if (layoutId) void isLayoutVerified(layoutId).then(setLayoutVerified);
  }, [layoutId]);
  // Re-read after each sync so the "waiting to sync" / "synced" label stays current.
  useEffect(() => void reload(), [reload, syncTick]);

  // For rounds this person scored with registered friends: has each friend confirmed their scores yet?
  const [seatStatus, setSeatStatus] = useState<Record<string, SeatStatus> | null>(null);
  const hasConfirmSeats = !!round && !round.shared && !!round.finished_at
    && round.players.some((p) => p.user_id && p.user_id !== round.owner_id);
  useEffect(() => {
    if (!hasConfirmSeats || guest) return;
    let stale = false;
    getSeatStatus(id).then((st) => !stale && setSeatStatus(st));
    return () => {
      stale = true;
    };
  }, [hasConfirmSeats, guest, id, syncTick]);

  // A round in progress with other people in it keeps refreshing while this screen is open (the app also syncs when
  // it comes to the foreground), so what the others enter shows up without leaving the screen.
  const watching = !!round && !guest && isLiveRound(
    { live: round.live, shared: round.shared, finished: !!round.finished_at, ownerId: round.owner_id },
    round.players.map((p) => p.user_id));
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => void sync().catch(() => {}), LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [watching, sync]);

  // Phone -> watch (issue #147): the signed-in user's own seat only, resent whenever the round, the viewed
  // hole, or that seat's scores change. The watch never receives anyone else's scores.
  const mine = round?.players.find((p) => p.user_id === ownerId);
  useEffect(() => {
    if (!round || !mine) return;
    activateWatchSync();
    sendRoundToWatch(buildWatchContext(round, hole, mine.scores));
    // mine.scores is a fresh object each reload; comparing its content (not identity) would need a deep
    // check for no real benefit, since WatchConnectivity context updates are cheap and idempotent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, hole, mine]);

  // Watch -> phone: a ref so the one-time subscription below always calls the current render's logic
  // without resubscribing (the handler needs `round`, `mySeat` etc., which only exist after the guard).
  const applyWatchTap = useRef<((message: WatchMessage) => void) | undefined>(undefined);
  useEffect(() => {
    const sub = onWatchMessage((message) => applyWatchTap.current?.(message));
    return () => sub.remove();
  }, []);

  const garmin = useGarminWatch(ownerId, round && mine && round.owner_id === ownerId ? round : null, () => { void reload(); pushSoon(); });

  if (!round) return <View style={s.screen} />;

  const par = round.pars[hole - 1];
  const finished = !!round.finished_at;
  const complete = isComplete(round.hole_count, round.players.map((p) => p.scores));

  const seatRound = { live: round.live, shared: round.shared, finished };
  const editable = (userId: string | null) => canEditSeat(seatRound, userId, ownerId);
  const hasFriendSeats = round.players.some((p) => p.user_id && p.user_id !== round.owner_id);
  const banner = liveBanner({ live: round.live, ownerName: round.owner_name }, !round.shared && !finished && hasFriendSeats && !guest);

  async function bump(playerId: string, seatUserId: string | null, current: number | undefined, delta: number | 'par') {
    if (!editable(seatUserId)) return;
    const next = delta === 'par' || current === undefined
      ? clampStrokes(par + (delta === 'par' ? 0 : delta))
      : clampStrokes(current + delta);
    const now = new Date().toISOString();
    // In a round someone else owns, only our own seat can be written (and it goes out through sync_my_seat).
    if (round!.live) await setLiveScore(round!.id, hole, next, now);
    else await setScore(playerId, round!.id, hole, next, now);
    await reload();
    pushSoon();
  }

  // Sharing the sender's own result, and asking the people they played with to join. Only the sender's own score and
  // course are in the message; nothing about the other players.
  const mySeat = round.players.find((p) => p.user_id !== null && p.user_id === round.owner_id);
  const myScored = mySeat ? Object.keys(mySeat.scores).length : 0;

  // A watch tap targets whichever hole the WATCH is showing, which may not be the hole displayed here on
  // the phone right now — watchTapTarget returns that hole directly rather than going through `bump`
  // (which always applies to this screen's own `hole` state).
  applyWatchTap.current = (message) => {
    const target = mySeat && watchTapTarget(message, { roundId: round!.id, canEditSeat: editable(mySeat.user_id) });
    if (!target) return;
    const next = clampStrokes(target.strokes);
    const now = new Date().toISOString();
    (round!.live ? setLiveScore(round!.id, target.hole, next, now) : setScore(mySeat!.id, round!.id, target.hole, next, now))
      .then(() => { void reload(); pushSoon(); });
  };
  const hasGuests = round.players.some((p) => p.user_id === null);
  // Throw tracking is for the person scoring the round, in their own seat only. Everyone else's score is still typed in with the steppers.
  const canTrackThrows = round.owner_id === ownerId && !round.shared && !round.live && !finished;

  async function shareScore() {
    if (!mySeat || myScored === 0) return;
    try {
      await Share.share({
        message: roundShareMessage({
          courseName: round!.course_name, total: totalStrokes(mySeat.scores),
          relative: relativeToPar(round!.pars, mySeat.scores), holesPlayed: myScored, holeCount: round!.hole_count,
        }),
      });
    } catch {
      // The share sheet failing to open is not worth an error message.
    }
  }

  async function inviteGroup() {
    const code = guest ? null : await myFriendCode().catch(() => null);
    try {
      await Share.share({ message: inviteMessage(code, code ? inviteLink(code) : null) });
    } catch {
      // As above.
    }
  }

  async function finish() {
    await finishRound(round!.id, new Date().toISOString());
    await reload();
    sync();
    // A moment after the screen settles, and only when it is a good one; the store decides if the prompt shows.
    const id = round!.id;
    setTimeout(() => { void maybeAskForReview(ownerId, id); }, 1500);
  }

  async function saveParsEdit(pars: number[]): Promise<string | null> {
    const error = await setRoundPars(round!.id, pars);
    if (error) return error;
    setHole((h) => Math.min(h, pars.length));
    setEditingPars(false);
    await reload();
    pushSoon();
    return null;
  }

  // Only the person scoring a round in progress can change its holes and pars.
  const canEditPars = round.owner_id === ownerId && !round.shared && !finished;

  // "Is par N right for this hole?": one hole at a time, never blocking. Yes and Change both count the hole as checked.
  async function parYes() {
    await markHoleChecked(round!.id, hole);
    await reload();
  }
  async function parChange(par: number) {
    const error = await setHolePar(round!.id, hole, par);
    if (error) return;
    await reload();
    pushSoon();
  }

  function confirmDelete() {
    const message = guest
      ? 'It will be removed from this phone.'
      : "It will be deleted from your account and removed from your friends' history. A friend who confirmed their own scores keeps those scores.";
    Alert.alert('Delete this round?', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          await deleteRound(round!.id);
          sync(); // tell the server now if we are online; otherwise it is sent on the next sync
          router.back();
        },
      },
    ]);
  }

  const scoredHoles = (n: number) => round!.players.some((p) => p.scores[n] !== undefined);

  if (editingPars && canEditPars) {
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
        <Text style={s.muted}>{round.course_name}</Text>
        <RoundParsEditor
          pars={round.pars}
          scoredThrough={highestScoredHole(round.players.map((p) => p.scores))}
          verified={layoutVerified}
          onSave={saveParsEdit}
          onCancel={() => setEditingPars(false)} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.muted}>{round.course_name}</Text>

      {/* Hole header */}
      <View style={{
        backgroundColor: colors.brand, borderRadius: radius.lg, padding: 16, flexDirection: 'row', alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <NavButton icon="chevron-back" label="Previous hole" onPress={() => setHole(Math.max(1, hole - 1))} disabled={hole === 1} />
        <View style={{ alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 34, fontWeight: '800', letterSpacing: -0.5 }}>Hole {hole}</Text>
          <Text style={{ color: '#cfe9da', fontSize: 15, fontWeight: '600' }}>Par {par} · {hole} of {round.hole_count}</Text>
        </View>
        <NavButton icon="chevron-forward" label="Next hole" onPress={() => setHole(Math.min(round.hole_count, hole + 1))}
          disabled={hole === round.hole_count} />
      </View>

      {round.watch_done_at && !finished && (
        <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.brandSoft }}>
          <Ionicons name="watch-outline" size={22} color={colors.brandDark} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[s.h2, { fontSize: 15 }]}>Your watch finished this round</Text>
            <Text style={s.muted}>Check the scores and throws, fix anything that is wrong, then tap Finish round.</Text>
          </View>
        </View>
      )}

      {banner && (
        <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.brandSoft }}>
          <Ionicons name="radio" size={22} color={colors.brandDark} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[s.h2, { fontSize: 15 }]}>{banner.title}</Text>
            <Text style={s.muted}>{banner.detail}</Text>
          </View>
        </View>
      )}

      {shouldAskPar({ canEdit: canEditPars, verified: layoutVerified, checked: round.pars_checked, hole }) && (
        <ParCheck key={hole} hole={hole} par={par} onYes={parYes} onChange={parChange} />
      )}

      {canEditPars && (
        <Pressable onPress={() => setEditingPars(true)} accessibilityRole="button" accessibilityLabel="Edit holes and pars"
          style={{ alignSelf: 'center', paddingVertical: 4 }}>
          <Text style={{ color: colors.brand, fontWeight: '700', fontSize: 14 }}>
            {layoutVerified ? 'Edit holes & pars' : 'Pars not confirmed · Edit holes & pars'}
          </Text>
        </Pressable>
      )}

      {/* Progress dots: tap to jump */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginVertical: 4 }}>
        {Array.from({ length: round.hole_count }, (_, i) => i + 1).map((n) => (
          <Pressable key={n} onPress={() => setHole(n)} hitSlop={9} accessibilityRole="button" accessibilityLabel={`Go to hole ${n}`}
            style={{
              width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
              backgroundColor: n === hole ? colors.ink : scoredHoles(n) ? colors.brandSoft : colors.card,
              borderWidth: 1.5, borderColor: n === hole ? colors.ink : scoredHoles(n) ? colors.brand : colors.line,
            }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: n === hole ? '#fff' : colors.ink }}>{n}</Text>
          </Pressable>
        ))}
      </View>

      {round.players.map((p) => {
        const strokes = p.scores[hole];
        const rel = formatRelative(relativeToPar(round.pars, p.scores));
        return (
          <Card key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={[s.h2, { fontSize: 17 }]} numberOfLines={1}>{p.display_name}</Text>
              <Text style={s.muted}>
                {totalStrokes(p.scores)} total · <Text style={{ fontWeight: '800', color: rel.startsWith('-') ? colors.brand : colors.muted }}>{rel}</Text>
              </Text>
            </View>
            <Stepper label="−" onPress={() => bump(p.id, p.user_id, strokes, -1)} disabled={!editable(p.user_id)} />
            <Pressable onPress={() => bump(p.id, p.user_id, strokes, 'par')} disabled={!editable(p.user_id)}
              style={{ width: 52, alignItems: 'center' }}
              accessibilityLabel={`${p.display_name} strokes, tap to set par`}>
              <Text style={{ fontSize: 38, fontWeight: '800', color: strokes === undefined ? colors.line : colors.ink }}>
                {strokes ?? par}
              </Text>
            </Pressable>
            <Stepper label="+" onPress={() => bump(p.id, p.user_id, strokes, 1)} disabled={!editable(p.user_id)} />
          </Card>
        );
      })}

      {canTrackThrows && mySeat && (
        <ShotTracker
          roundId={round.id} hole={hole} holeCount={round.hole_count} tracking={round.track_shots} shots={shots}
          entered={mySeat.scores[hole]} onNextHole={() => setHole((h) => Math.min(round.hole_count, h + 1))}
          setStrokes={async (strokes) => { await bump(mySeat.id, mySeat.user_id, mySeat.scores[hole], strokes - (mySeat.scores[hole] ?? par)); }}
          guest={guest} onChange={reload} />
      )}

      {garmin.available && !finished && !round.live && !round.shared && mySeat && (
        <Button title={garmin.onWatch ? 'On your watch' : 'Start on watch'} variant="soft" onPress={() => void garmin.startOnWatch()} style={{ marginTop: 12 }} />
      )}

      {!finished && !round.live && (
        <Button title={complete ? 'Finish round' : 'Finish round (some holes unscored)'} onPress={finish}
          variant={complete || round.watch_done_at ? 'primary' : 'ghost'} style={{ marginTop: 12 }} />
      )}
      {finished && (
        <View style={{ alignItems: 'center', marginTop: 12, gap: 8 }}>
          {round.shared ? (
            <>
              <Badge label="Shared with you" />
              <Text style={[s.muted, { textAlign: 'center' }]}>Scored by someone you played with, so it's read-only.</Text>
            </>
          ) : (
            <Badge
              label={guest ? 'Finished · on this phone only' : round.dirty ? 'Finished · waiting to sync' : 'Finished · synced'}
              tone={!guest && round.dirty ? 'warn' : 'good'} />
          )}
        </View>
      )}
      {finished && (myScored > 0 || hasGuests) && (
        <Card style={{ gap: 8 }}>
          <Text style={s.label}>SHARE</Text>
          {myScored > 0 && <Button title="Share my score" variant="soft" onPress={() => void shareScore()} />}
          {hasGuests && (
            <>
              <Button title="Invite your group to Discores" variant="soft" onPress={() => void inviteGroup()} />
              <Text style={[s.muted, { fontSize: 12 }]}>
                Players you typed in by name can install Discores and keep their own rounds.
              </Text>
            </>
          )}
        </Card>
      )}
      {finished && hasConfirmSeats && seatStatus && (
        <Card style={{ gap: 6 }}>
          <Text style={s.label}>FRIENDS' CONFIRMATION</Text>
          {round.players.filter((p) => p.user_id && p.user_id !== round.owner_id).map((p) => {
            const st = seatStatus[p.id];
            return (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{p.display_name}</Text>
                <Badge
                  label={st === 'confirmed' ? 'Confirmed' : st === 'declined' ? 'Declined' : 'Waiting to confirm'}
                  tone={st === 'confirmed' ? 'good' : st === 'declined' ? 'neutral' : 'warn'} />
              </View>
            );
          })}
          <Text style={[s.muted, { fontSize: 12 }]}>
            A friend's scores join their history only after they confirm them.
          </Text>
        </Card>
      )}
      {round.owner_id === ownerId && !round.shared && (
        <Button title="Delete round" variant="ghost" onPress={confirmDelete} />
      )}
    </ScrollView>
  );
}

function NavButton({ icon, label, onPress, disabled }: {
  icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityLabel={label}
      style={{
        width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center',
        justifyContent: 'center', opacity: disabled ? 0.3 : 1,
      }}>
      <Ionicons name={icon} size={26} color="#fff" />
    </Pressable>
  );
}

function Stepper({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityLabel={label === '+' ? 'Add stroke' : 'Remove stroke'}
      style={({ pressed }) => ({
        width: 50, height: 50, borderRadius: 25, backgroundColor: label === '+' ? colors.brand : colors.brandSoft,
        alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : pressed ? 0.8 : 1,
      })}>
      <Ionicons name={label === '+' ? 'add' : 'remove'} size={28} color={label === '+' ? '#fff' : colors.brandDark} />
    </Pressable>
  );
}
