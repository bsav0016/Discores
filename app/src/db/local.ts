import * as SQLite from 'expo-sqlite';
import { parsError, samePars } from '@/domain/pars';
import { allChecked, parseChecked, withChecked, withHolePar } from '@/domain/parsCheck';
import { holesScored, relativeToPar, totalStrokes, type ScoreMap } from '@/domain/scoring';
import type { StatRound } from '@/domain/stats';
import type { Shot, ShotKind } from '@/domain/shots';
import type { TrackedRound } from '@/domain/throwStats';
import type { WatchAction, WatchRoundState } from '@/domain/watchLink';
import type { LiveAction, LiveLocalRound } from '@/sync/live';
import type { LocalRoundState, RestoreAction } from '@/sync/restore';
import { migrate } from './migrations';

// Local-first store. Everything the scorekeeper needs works with no network;
// rows flagged dirty are pushed by the sync engine.

export type LayoutRow = {
  layout_id: string;
  course_id: string;
  course_name: string;
  area: string | null;
  hole_count: number;
  pars: number[];
  /** True once the holes and pars have been confirmed (by the admin or by agreeing players). */
  verified: boolean;
};

export type PlayerRow = {
  id: string;
  round_id: string;
  user_id: string | null;
  guest_name: string | null;
  /** Display name of a registered player (a friend, or someone in a round shared with us). */
  name: string | null;
  position: number;
};

export type FriendRow = {
  friendship_id: string;
  user_id: string;
  display_name: string;
  /** 'friend', 'incoming' (they asked you) or 'outgoing' (you asked them). */
  kind: 'friend' | 'incoming' | 'outgoing';
};

/** A finished round someone else scored that includes us, as returned by pull_shared_rounds(). */
export type SharedRound = {
  id: string;
  layout_id: string;
  course_name: string;
  hole_count: number;
  pars: number[];
  started_at: string;
  finished_at: string;
  players: {
    id: string;
    position: number;
    is_me: boolean;
    /** The player's account id: ours, or an accepted friend's. Absent for guests, strangers and old servers. */
    user_id?: string | null;
    name: string;
    scores: { hole_number: number; strokes: number; updated_at: string }[];
  }[];
};

export type RoundRow = {
  id: string;
  owner_id: string;
  layout_id: string;
  course_name: string;
  hole_count: number;
  pars: number[];
  /** The holes whose par the player confirmed or set while playing (local only). */
  pars_checked: number[];
  started_at: string;
  finished_at: string | null;
  dirty: boolean;
  /** Scored by someone else; read-only here (except our own seat while the round is live). */
  shared: boolean;
  /** Someone else's round in progress that we follow and may score our own seat in. */
  live: boolean;
  /** Who owns a live round (null for every other round). */
  owner_name: string | null;
  /** The player turned on throw tracking for this round (local only). */
  track_shots: boolean;
  /** When a Garmin watch said the round is done (local only). The round is finished on the phone, after a review. */
  watch_done_at: string | null;
  /** Why the latest sync of this round failed, if it did. */
  sync_error: { kind: 'offline' | 'rejected'; message: string; at: string } | null;
};

export type RoundDetail = RoundRow & {
  players: (PlayerRow & { scores: ScoreMap; display_name: string })[];
};

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb() {
  dbPromise ??= open().catch((error) => {
    // Do not cache a failed open: the next call tries again instead of failing forever.
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

async function open() {
  const db = await SQLite.openDatabaseAsync('discores.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db);
  return db;
}

// ------------------------------------------------------------------ layouts
export async function replaceLayouts(layouts: LayoutRow[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM layouts');
    for (const l of layouts) {
      await db.runAsync(
        'INSERT INTO layouts (layout_id, course_id, course_name, area, hole_count, pars, verified) VALUES (?,?,?,?,?,?,?)',
        l.layout_id, l.course_id, l.course_name, l.area, l.hole_count, JSON.stringify(l.pars), l.verified ? 1 : 0,
      );
    }
  });
}

/** Adds or updates one cached layout, e.g. when a course is picked from search or added by the user. */
export async function upsertLayout(l: LayoutRow) {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO layouts (layout_id, course_id, course_name, area, hole_count, pars, verified) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(layout_id) DO UPDATE SET course_name = excluded.course_name, area = excluded.area,
       hole_count = excluded.hole_count, pars = excluded.pars, verified = excluded.verified`,
    l.layout_id, l.course_id, l.course_name, l.area, l.hole_count, JSON.stringify(l.pars), l.verified ? 1 : 0,
  );
}

/** Drops cached layouts the server no longer has. Rounds keep their own copy of the course name and pars. */
export async function removeLayouts(layoutIds: string[]) {
  if (layoutIds.length === 0) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const id of layoutIds) await db.runAsync('DELETE FROM layouts WHERE layout_id = ?', id);
  });
}

export async function listLayouts(): Promise<LayoutRow[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM layouts ORDER BY course_name');
  return rows.map((r) => ({ ...r, pars: JSON.parse(r.pars), verified: r.verified === 1 }));
}

// ------------------------------------------------------------------- rounds
export async function createRound(args: {
  id: string;
  ownerId: string;
  layout: LayoutRow;
  players: { id: string; userId: string | null; guestName: string | null; name?: string | null }[];
  startedAt: string;
}) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO rounds (id, owner_id, layout_id, course_name, hole_count, pars, started_at, dirty)
       VALUES (?,?,?,?,?,?,?,1)`,
      args.id, args.ownerId, args.layout.layout_id, args.layout.course_name,
      args.layout.hole_count, JSON.stringify(args.layout.pars), args.startedAt,
    );
    for (const [i, p] of args.players.entries()) {
      await db.runAsync(
        'INSERT INTO round_players (id, round_id, user_id, guest_name, name, position) VALUES (?,?,?,?,?,?)',
        p.id, args.id, p.userId, p.guestName, p.name ?? null, i,
      );
    }
  });
}

/** Owner and seat id for rounds played without an account. They never leave the device until adopted. */
export const GUEST_ID = 'guest';

export async function countGuestRounds(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rounds WHERE owner_id = ?', GUEST_ID);
  return row?.n ?? 0;
}

/** Moves rounds played as a guest onto a real account (dirty, so they sync next). Returns how many moved. */
export async function adoptGuestRounds(userId: string, name: string): Promise<number> {
  const db = await getDb();
  let moved = 0;
  await db.withTransactionAsync(async () => {
    const r = await db.runAsync('UPDATE rounds SET owner_id = ?, dirty = 1, rev = rev + 1 WHERE owner_id = ?', userId, GUEST_ID);
    moved = r.changes;
    if (moved > 0) await db.runAsync('UPDATE round_players SET user_id = ?, name = ? WHERE user_id = ?', userId, name, GUEST_ID);
  });
  return moved;
}

export async function setScore(playerId: string, roundId: string, hole: number, strokes: number, now: string) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO scores (round_player_id, hole_number, strokes, updated_at) VALUES (?,?,?,?)
       ON CONFLICT (round_player_id, hole_number) DO UPDATE SET strokes = excluded.strokes, updated_at = excluded.updated_at`,
      playerId, hole, strokes, now,
    );
    await db.runAsync('UPDATE rounds SET dirty = 1, rev = rev + 1 WHERE id = ?', roundId);
  });
}

/**
 * Changes the holes and pars of one of the user's own rounds that is still in progress. The round's hole count
 * follows the length of `pars`. A round cannot shrink below a hole that already has a score, and a finished round
 * or one shared with us is left alone. Returns an error message to show, or null when it was saved (or nothing
 * changed). The change is marked dirty so it syncs, and `pars_edited` remembers it for suggesting to the course.
 */
export async function setRoundPars(roundId: string, pars: number[]): Promise<string | null> {
  const db = await getDb();
  const round = await db.getFirstAsync<any>('SELECT * FROM rounds WHERE id = ?', roundId);
  if (!round) return 'This round no longer exists.';
  if (round.shared || round.finished_at) return 'Only a round in progress can be changed.';
  const rows = await db.getAllAsync<{ hole_number: number }>(
    `SELECT s.hole_number FROM scores s JOIN round_players p ON p.id = s.round_player_id WHERE p.round_id = ?`, roundId);
  const scoredThrough = rows.reduce((m, r) => Math.max(m, r.hole_number), 0);
  const error = parsError(pars, scoredThrough);
  if (error) return error;
  if (samePars(JSON.parse(round.pars), pars)) return null;
  await db.runAsync(
    'UPDATE rounds SET pars = ?, hole_count = ?, pars_edited = 1, dirty = 1, rev = rev + 1 WHERE id = ?',
    JSON.stringify(pars), pars.length, roundId);
  return null;
}

/**
 * The player says hole `hole` has the par the round shows ("Yes, par 3 is right"). Remembered on this phone only: nothing
 * about the round changes, so nothing is synced. Ignored for a finished round and for one shared with us.
 */
export async function markHoleChecked(roundId: string, hole: number): Promise<void> {
  const db = await getDb();
  const round = await db.getFirstAsync<any>('SELECT pars, pars_checked, shared, finished_at FROM rounds WHERE id = ?', roundId);
  if (!round || round.shared || round.finished_at) return;
  if (hole < 1 || hole > (JSON.parse(round.pars) as number[]).length) return;
  await db.runAsync('UPDATE rounds SET pars_checked = ? WHERE id = ?', JSON.stringify(withChecked(parseChecked(round.pars_checked), hole)), roundId);
}

/**
 * The player sets the par of one hole while playing it ("Change"). The hole counts as checked. Unlike setRoundPars this does
 * not mark the pars as edited, so changing one hole is not a vote for the whole course until every hole has been checked.
 * Returns an error message to show, or null.
 */
export async function setHolePar(roundId: string, hole: number, par: number): Promise<string | null> {
  const db = await getDb();
  const round = await db.getFirstAsync<any>('SELECT * FROM rounds WHERE id = ?', roundId);
  if (!round) return 'This round no longer exists.';
  if (round.shared || round.finished_at) return 'Only a round in progress can be changed.';
  const pars = JSON.parse(round.pars) as number[];
  const next = withHolePar(pars, hole, par);
  if (!next) return 'That par is not valid.';
  const checked = JSON.stringify(withChecked(parseChecked(round.pars_checked), hole));
  if (samePars(pars, next)) {
    await db.runAsync('UPDATE rounds SET pars_checked = ? WHERE id = ?', checked, roundId);
    return null;
  }
  await db.runAsync('UPDATE rounds SET pars = ?, pars_checked = ?, dirty = 1, rev = rev + 1 WHERE id = ?', JSON.stringify(next), checked, roundId);
  return null;
}

/** The user's own finished rounds whose pars are a vote (edited, or every hole checked) and have not been suggested to the course yet, oldest first. */
export async function listPendingSuggestions(ownerId: string) {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    `SELECT id, layout_id, pars, pars_edited, pars_checked, finished_at FROM rounds
      WHERE owner_id = ? AND shared = 0 AND pending_delete = 0 AND finished_at IS NOT NULL
        AND (pars_edited = 1 OR pars_checked <> '[]')
      ORDER BY finished_at`, ownerId);
  // An edit is a vote. Checks are a vote only once every hole was checked: with some holes unchecked the pars are partly
  // placeholders, and two players leaving the same placeholders would otherwise "agree" on pars nobody looked at.
  return rows.filter((r) => r.pars_edited === 1 || allChecked(parseChecked(r.pars_checked), (JSON.parse(r.pars) as number[]).length)).map((r) => ({
    roundId: r.id as string, layoutId: r.layout_id as string, pars: JSON.parse(r.pars) as number[],
    finishedAt: r.finished_at as string,
  }));
}

/** Stops a round's pars from being suggested again. Local only: it does not touch the revision or the sync flag. */
export async function clearSuggestion(roundId: string) {
  const db = await getDb();
  await db.runAsync("UPDATE rounds SET pars_edited = 0, pars_checked = '[]' WHERE id = ?", roundId);
}

/** Whether the cached course layout for a round has confirmed pars (false when the layout is not cached). */
export async function isLayoutVerified(layoutId: string): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ verified: number }>('SELECT verified FROM layouts WHERE layout_id = ?', layoutId);
  return row?.verified === 1;
}

export async function finishRound(roundId: string, now: string) {
  const db = await getDb();
  // Finishing twice (or on a second device) keeps the first time, the same rule the server applies.
  await db.runAsync('UPDATE rounds SET finished_at = COALESCE(finished_at, ?), dirty = 1, rev = rev + 1 WHERE id = ?', now, roundId);
}

/**
 * Deletes a round. A round that exists only on this phone (played as a guest, or shared with us and read-only here)
 * is removed at once. One of our own rounds may be on the server, so it is hidden and queued ('queued') until the
 * server has deleted it too; the sync engine finishes the job, so the delete also works offline.
 */
export async function deleteRound(roundId: string): Promise<'removed' | 'queued'> {
  const db = await getDb();
  const round = await db.getFirstAsync<{ owner_id: string; shared: number }>(
    'SELECT owner_id, shared FROM rounds WHERE id = ?', roundId);
  if (!round) return 'removed';
  if (round.shared || round.owner_id === GUEST_ID) {
    await db.runAsync('DELETE FROM rounds WHERE id = ?', roundId);
    return 'removed';
  }
  await db.runAsync('UPDATE rounds SET pending_delete = 1 WHERE id = ?', roundId);
  // The positions go at once, not when the server confirms the delete.
  await db.runAsync('DELETE FROM shots WHERE round_id = ?', roundId);
  return 'queued';
}

export async function listPendingDeleteIds(ownerId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM rounds WHERE owner_id = ? AND pending_delete = 1', ownerId);
  return rows.map((r) => r.id);
}

/** Removes a queued delete from this phone once the server has confirmed it. */
export async function finishPendingDelete(roundId: string) {
  const db = await getDb();
  await db.runAsync('DELETE FROM rounds WHERE id = ? AND pending_delete = 1', roundId);
}

function toRound(r: any): RoundRow {
  const { sync_error_kind, sync_error_message, sync_error_at, ...rest } = r;
  return {
    ...rest, pars: JSON.parse(r.pars), pars_checked: parseChecked(r.pars_checked), dirty: !!r.dirty, shared: !!r.shared, live: !!r.live, track_shots: !!r.track_shots,
    sync_error: sync_error_kind
      ? { kind: sync_error_kind, message: sync_error_message ?? '', at: sync_error_at ?? '' }
      : null,
  };
}

/** History rows (own and shared), summarised for the signed-in user's own seat. */
export async function listRounds(
  ownerId: string,
): Promise<(RoundRow & { total: number; scored: number; relative: number })[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM rounds WHERE owner_id = ? AND pending_delete = 0 ORDER BY started_at DESC', ownerId);
  const scoreRows = await db.getAllAsync<{ round_id: string; hole_number: number; strokes: number }>(
    `SELECT p.round_id, s.hole_number, s.strokes FROM scores s
       JOIN round_players p ON p.id = s.round_player_id
       JOIN rounds r ON r.id = p.round_id
      WHERE r.owner_id = ? AND r.pending_delete = 0 AND p.user_id = r.owner_id`, ownerId);
  const byRound = new Map<string, ScoreMap>();
  for (const s of scoreRows) {
    const m = byRound.get(s.round_id) ?? {};
    m[s.hole_number] = s.strokes;
    byRound.set(s.round_id, m);
  }
  return rows.map((r) => {
    const round = toRound(r);
    const scores = byRound.get(round.id) ?? {};
    return {
      ...round,
      total: totalStrokes(scores),
      scored: holesScored(scores),
      relative: relativeToPar(round.pars, scores),
    };
  });
}

/** Finished rounds (own and shared) with the signed-in player's own scores, for the stats screen. */
export async function listStatRounds(ownerId: string): Promise<StatRound[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM rounds WHERE owner_id = ? AND finished_at IS NOT NULL AND pending_delete = 0', ownerId);
  const scoreRows = await db.getAllAsync<{ round_id: string; hole_number: number; strokes: number }>(
    `SELECT p.round_id, s.hole_number, s.strokes FROM scores s
       JOIN round_players p ON p.id = s.round_player_id
       JOIN rounds r ON r.id = p.round_id
      WHERE r.owner_id = ? AND r.pending_delete = 0 AND r.finished_at IS NOT NULL AND p.user_id = r.owner_id`, ownerId);
  const byRound = new Map<string, ScoreMap>();
  for (const s of scoreRows) {
    const m = byRound.get(s.round_id) ?? {};
    m[s.hole_number] = s.strokes;
    byRound.set(s.round_id, m);
  }
  return rows.map((r) => ({
    id: r.id, layoutId: r.layout_id, courseName: r.course_name, pars: JSON.parse(r.pars),
    startedAt: r.started_at, scores: byRound.get(r.id) ?? {},
  }));
}

/** A finished round with every seat, for comparing the people who played it (see domain/together.ts). */
export type TogetherRound = {
  id: string;
  layoutId: string;
  courseName: string;
  pars: number[];
  startedAt: string;
  players: {
    /** The seat's account id; null for a guest, or a shared-round player who is not our friend. */
    userId: string | null;
    name: string;
    scores: ScoreMap;
  }[];
};

/**
 * Finished rounds on this phone, own and shared, with every seat's scores. A shared round only knows the account id
 * of ourselves and our friends (see migration 0031), so other players come back with userId null. Rounds we follow
 * while they are played, and rounds waiting to be deleted, are left out.
 */
export async function listTogetherRounds(ownerId: string): Promise<TogetherRound[]> {
  const db = await getDb();
  const rounds = await db.getAllAsync<any>(
    `SELECT * FROM rounds WHERE owner_id = ? AND finished_at IS NOT NULL AND pending_delete = 0 AND live = 0
      ORDER BY started_at DESC`, ownerId);
  const players = await db.getAllAsync<PlayerRow>(
    `SELECT p.* FROM round_players p JOIN rounds r ON r.id = p.round_id
      WHERE r.owner_id = ? AND r.finished_at IS NOT NULL AND r.pending_delete = 0 AND r.live = 0
      ORDER BY p.position`, ownerId);
  const scoreRows = await db.getAllAsync<{ round_player_id: string; hole_number: number; strokes: number }>(
    `SELECT s.round_player_id, s.hole_number, s.strokes FROM scores s
       JOIN round_players p ON p.id = s.round_player_id JOIN rounds r ON r.id = p.round_id
      WHERE r.owner_id = ? AND r.finished_at IS NOT NULL AND r.pending_delete = 0 AND r.live = 0`, ownerId);
  const scoresOf = new Map<string, ScoreMap>();
  for (const s of scoreRows) {
    const m = scoresOf.get(s.round_player_id) ?? {};
    m[s.hole_number] = s.strokes;
    scoresOf.set(s.round_player_id, m);
  }
  const byRound = new Map<string, TogetherRound['players']>();
  for (const p of players) {
    const list = byRound.get(p.round_id) ?? [];
    list.push({
      userId: p.user_id, name: p.user_id === ownerId ? 'You' : (p.guest_name ?? p.name ?? 'Player'),
      scores: scoresOf.get(p.id) ?? {},
    });
    byRound.set(p.round_id, list);
  }
  return rounds.map((r) => ({
    id: r.id, layoutId: r.layout_id, courseName: r.course_name, pars: JSON.parse(r.pars), startedAt: r.started_at,
    players: byRound.get(r.id) ?? [],
  }));
}

export async function getRound(roundId: string): Promise<RoundDetail | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<any>('SELECT * FROM rounds WHERE id = ?', roundId);
  if (!r) return null;
  const players = await db.getAllAsync<PlayerRow>(
    'SELECT * FROM round_players WHERE round_id = ? ORDER BY position', roundId);
  const scores = await db.getAllAsync<{ round_player_id: string; hole_number: number; strokes: number }>(
    `SELECT s.* FROM scores s JOIN round_players p ON p.id = s.round_player_id WHERE p.round_id = ?`, roundId);
  return {
    ...toRound(r),
    players: players.map((p) => ({
      ...p,
      // The signed-in user's own seat carries their id (owner_id also holds it for shared rounds).
      display_name: p.user_id && p.user_id === r.owner_id ? 'You' : (p.guest_name ?? p.name ?? 'Player'),
      scores: Object.fromEntries(
        scores.filter((s) => s.round_player_id === p.id).map((s) => [s.hole_number, s.strokes])),
    })),
  };
}

// --------------------------------------------------------------------- sync
export async function listDirtyRoundIds(ownerId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM rounds WHERE owner_id = ? AND dirty = 1 AND pending_delete = 0 AND shared = 0', ownerId);
  return rows.map((r) => r.id);
}

export async function getSyncSource(roundId: string) {
  const db = await getDb();
  const round = await db.getFirstAsync<any>('SELECT * FROM rounds WHERE id = ?', roundId);
  const players = await db.getAllAsync<PlayerRow>('SELECT * FROM round_players WHERE round_id = ?', roundId);
  const scores = await db.getAllAsync<any>(
    `SELECT s.* FROM scores s JOIN round_players p ON p.id = s.round_player_id WHERE p.round_id = ?`, roundId);
  return { round, players, scores };
}

/** Clears dirty only if nothing changed since the pushed revision (edits during an in-flight push bump rev). */
export async function markSynced(roundId: string, pushedRev: number) {
  const db = await getDb();
  await db.runAsync(
    `UPDATE rounds SET dirty = 0, sync_error_kind = NULL, sync_error_message = NULL, sync_error_at = NULL
      WHERE id = ? AND rev = ?`, roundId, pushedRev);
}

/** Keeps the reason for a failed push (only the kind and the server's short message; no round content). */
export async function recordSyncFailure(roundId: string, failure: { kind: 'offline' | 'rejected'; message: string }) {
  const db = await getDb();
  await db.runAsync(
    'UPDATE rounds SET sync_error_kind = ?, sync_error_message = ?, sync_error_at = ? WHERE id = ?',
    failure.kind, failure.message, new Date().toISOString(), roundId);
}

// -------------------------------------------------------------- live rounds
/**
 * Writes the signed-in user's own score in a live round someone else owns. Only our own seat can be written: every
 * other seat on this copy is read-only. Returns false when this is not a live round of ours or we have no seat in it.
 * The round is marked dirty so the seat is sent with the next sync.
 */
export async function setLiveScore(roundId: string, hole: number, strokes: number, now: string): Promise<boolean> {
  const db = await getDb();
  const seat = await db.getFirstAsync<{ id: string }>(
    `SELECT p.id FROM round_players p JOIN rounds r ON r.id = p.round_id
      WHERE r.id = ? AND r.live = 1 AND r.finished_at IS NULL AND r.pending_delete = 0 AND p.user_id = r.owner_id`,
    roundId);
  if (!seat) return false;
  await setScore(seat.id, roundId, hole, strokes, now);
  return true;
}

/** Followed rounds with scores of ours that the server has not seen yet. */
export async function listDirtyLiveRoundIds(ownerId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM rounds WHERE owner_id = ? AND live = 1 AND dirty = 1 AND pending_delete = 0', ownerId);
  return rows.map((r) => r.id);
}

/** Our own seat's scores in a followed round, with the revision they were read at (for markSynced). */
export async function getLiveSeat(roundId: string) {
  const db = await getDb();
  const round = await db.getFirstAsync<{ rev: number }>('SELECT rev FROM rounds WHERE id = ?', roundId);
  const scores = await db.getAllAsync<{ hole_number: number; strokes: number; updated_at: string }>(
    `SELECT s.hole_number, s.strokes, s.updated_at FROM scores s
       JOIN round_players p ON p.id = s.round_player_id JOIN rounds r ON r.id = p.round_id
      WHERE r.id = ? AND p.user_id = r.owner_id ORDER BY s.hole_number`, roundId);
  return { scores, rev: round?.rev ?? 0 };
}

/** What the phone holds for planLive(): our own rounds, rounds we follow, and finished shared rounds. */
export async function listLiveState(ownerId: string): Promise<LiveLocalRound[]> {
  const db = await getDb();
  const rounds = await db.getAllAsync<any>(
    'SELECT id, dirty, pending_delete, finished_at, shared, live FROM rounds WHERE owner_id = ?', ownerId);
  const players = await db.getAllAsync<{ id: string; round_id: string }>(
    'SELECT p.id, p.round_id FROM round_players p JOIN rounds r ON r.id = p.round_id WHERE r.owner_id = ?', ownerId);
  const scores = await db.getAllAsync<{ round_player_id: string; hole_number: number; updated_at: string }>(
    `SELECT s.round_player_id, s.hole_number, s.updated_at FROM scores s
       JOIN round_players p ON p.id = s.round_player_id JOIN rounds r ON r.id = p.round_id WHERE r.owner_id = ?`, ownerId);
  const byRound = new Map<string, LiveLocalRound>(rounds.map((r) => [r.id, {
    id: r.id, kind: r.live ? 'live' : r.shared ? 'history' : 'owned', dirty: !!r.dirty, pendingDelete: !!r.pending_delete,
    finishedAt: r.finished_at, playerIds: [], scores: {},
  }]));
  const roundOfPlayer = new Map<string, string>();
  for (const p of players) {
    roundOfPlayer.set(p.id, p.round_id);
    byRound.get(p.round_id)?.playerIds.push(p.id);
  }
  for (const s of scores) {
    const roundId = roundOfPlayer.get(s.round_player_id);
    if (roundId) byRound.get(roundId)!.scores[`${s.round_player_id}:${s.hole_number}`] = s.updated_at;
  }
  return [...byRound.values()];
}

/**
 * Applies a plan from planLive(). Merged scores are not edits of ours: dirty and rev are left alone, so a pull never
 * queues a push. A new followed round starts clean.
 */
export async function applyLive(myId: string, actions: LiveAction[]) {
  if (actions.length === 0) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const a of actions) {
      if (a.type === 'drop') {
        await db.runAsync('DELETE FROM rounds WHERE id = ? AND owner_id = ? AND live = 1', a.id, myId);
      } else if (a.type === 'insert') {
        const r = a.round;
        await db.runAsync(
          `INSERT OR IGNORE INTO rounds (id, owner_id, layout_id, course_name, hole_count, pars, started_at, finished_at,
                                         dirty, rev, shared, live, owner_name) VALUES (?,?,?,?,?,?,?,?,0,0,1,1,?)`,
          r.id, myId, r.layout_id, r.course_name, r.hole_count, JSON.stringify(r.pars), r.started_at, r.finished_at,
          r.owner_name);
        for (const p of r.players) {
          await insertLivePlayer(db, r.id, myId, p);
          for (const s of p.scores) await insertRestoredScore(db, p.id, s.hole_number, s.strokes, s.updated_at);
        }
      } else {
        if (a.finishedAt) await db.runAsync('UPDATE rounds SET finished_at = ? WHERE id = ?', a.finishedAt, a.id);
        for (const p of a.players) await insertLivePlayer(db, a.id, myId, p);
        for (const s of a.scores) await insertRestoredScore(db, s.playerId, s.hole, s.strokes, s.updatedAt);
      }
    }
  });
}

async function insertLivePlayer(
  db: SQLite.SQLiteDatabase, roundId: string, myId: string,
  p: { id: string; position: number; is_me: boolean; user_id?: string | null; name: string },
) {
  await db.runAsync(
    'INSERT OR IGNORE INTO round_players (id, round_id, user_id, guest_name, name, position) VALUES (?,?,?,?,?,?)',
    p.id, roundId, p.is_me ? myId : (p.user_id ?? null), null, p.name, p.position,
  );
}

// ------------------------------------------------------------ restore (own rounds)
/** What this phone holds for the user's own rounds, for planRestore(). Shared (read-only) rounds are not included. */
export async function listRestoreState(ownerId: string): Promise<LocalRoundState[]> {
  const db = await getDb();
  const rounds = await db.getAllAsync<any>(
    'SELECT id, dirty, pending_delete, finished_at FROM rounds WHERE owner_id = ? AND shared = 0', ownerId);
  const players = await db.getAllAsync<{ id: string; round_id: string }>(
    'SELECT p.id, p.round_id FROM round_players p JOIN rounds r ON r.id = p.round_id WHERE r.owner_id = ? AND r.shared = 0',
    ownerId);
  const scores = await db.getAllAsync<{ round_player_id: string; hole_number: number; updated_at: string }>(
    `SELECT s.round_player_id, s.hole_number, s.updated_at FROM scores s
     JOIN round_players p ON p.id = s.round_player_id JOIN rounds r ON r.id = p.round_id
     WHERE r.owner_id = ? AND r.shared = 0`, ownerId);
  const byRound = new Map<string, LocalRoundState>(rounds.map((r) => [r.id, {
    id: r.id, dirty: !!r.dirty, pendingDelete: !!r.pending_delete, finishedAt: r.finished_at, playerIds: [], scores: {},
  }]));
  const roundOfPlayer = new Map<string, string>();
  for (const p of players) {
    roundOfPlayer.set(p.id, p.round_id);
    byRound.get(p.round_id)?.playerIds.push(p.id);
  }
  for (const s of scores) {
    const roundId = roundOfPlayer.get(s.round_player_id);
    if (roundId) byRound.get(roundId)!.scores[`${s.round_player_id}:${s.hole_number}`] = s.updated_at;
  }
  return [...byRound.values()];
}

/**
 * Applies a plan from planRestore(). Restored rows are clean (dirty = 0): they came from the server, so there is
 * nothing to push, and sync_round is never called for them, which also means no friend is asked to confirm again.
 */
export async function applyRestore(ownerId: string, actions: RestoreAction[]) {
  if (actions.length === 0) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const a of actions) {
      if (a.type === 'drop') {
        await db.runAsync('DELETE FROM rounds WHERE id = ? AND owner_id = ? AND shared = 0', a.id, ownerId);
      } else if (a.type === 'insert') {
        const r = a.round;
        // A stale shared copy of this id (or another account's) must not block the restore.
        await db.runAsync('DELETE FROM rounds WHERE id = ? AND (shared = 1 OR owner_id <> ?)', r.id, ownerId);
        await db.runAsync(
          `INSERT OR IGNORE INTO rounds (id, owner_id, layout_id, course_name, hole_count, pars, started_at, finished_at,
                                         dirty, rev, shared) VALUES (?,?,?,?,?,?,?,?,0,0,0)`,
          r.id, ownerId, r.layout_id, r.course_name, r.hole_count, JSON.stringify(r.pars), r.started_at, r.finished_at,
        );
        for (const p of r.players) await insertRestoredPlayer(db, r.id, p);
        for (const p of r.players) {
          for (const s of p.scores) await insertRestoredScore(db, p.id, s.hole_number, s.strokes, s.updated_at);
        }
      } else {
        if (a.finishedAt) await db.runAsync('UPDATE rounds SET finished_at = ? WHERE id = ?', a.finishedAt, a.id);
        for (const p of a.players) await insertRestoredPlayer(db, a.id, p);
        for (const s of a.scores) await insertRestoredScore(db, s.playerId, s.hole, s.strokes, s.updatedAt);
      }
    }
  });
}

async function insertRestoredPlayer(
  db: SQLite.SQLiteDatabase, roundId: string,
  p: { id: string; position: number; user_id: string | null; guest_name: string | null; name: string | null },
) {
  await db.runAsync(
    'INSERT OR IGNORE INTO round_players (id, round_id, user_id, guest_name, name, position) VALUES (?,?,?,?,?,?)',
    p.id, roundId, p.user_id, p.guest_name, p.name, p.position,
  );
}

async function insertRestoredScore(
  db: SQLite.SQLiteDatabase, playerId: string, hole: number, strokes: number, updatedAt: string,
) {
  await db.runAsync(
    `INSERT INTO scores (round_player_id, hole_number, strokes, updated_at) VALUES (?,?,?,?)
     ON CONFLICT (round_player_id, hole_number) DO UPDATE SET strokes = excluded.strokes, updated_at = excluded.updated_at`,
    playerId, hole, strokes, updatedAt,
  );
}

// ------------------------------------------------------------------ friends
export async function replaceFriends(rows: FriendRow[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM friends');
    for (const f of rows) {
      await db.runAsync(
        'INSERT INTO friends (friendship_id, user_id, display_name, kind) VALUES (?,?,?,?)',
        f.friendship_id, f.user_id, f.display_name, f.kind,
      );
    }
  });
}

export async function listFriends(): Promise<FriendRow[]> {
  const db = await getDb();
  return db.getAllAsync<FriendRow>(
    `SELECT * FROM friends ORDER BY CASE kind WHEN 'incoming' THEN 0 WHEN 'friend' THEN 1 ELSE 2 END, display_name`);
}

// ------------------------------------------------------------ shared rounds
/**
 * Replaces our local copy of rounds shared with us. They are stored read-only (dirty = 0, never pushed): the
 * round row's owner_id is the signed-in user so the history query finds it, and our own seat carries our id.
 */
export async function replaceSharedRounds(myId: string, rounds: SharedRound[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    // Followed (live) rounds are not history: they go away when the round ends or the server stops listing them.
    await db.runAsync('DELETE FROM rounds WHERE shared = 1 AND live = 0 AND owner_id = ?', myId);
    for (const r of rounds) {
      // Another account on this device may hold a stale copy of the same round; this account's view replaces it.
      await db.runAsync('DELETE FROM rounds WHERE id = ? AND owner_id <> ?', r.id, myId);
      // The round we followed is now finished and confirmed, so it moves into history, unless our own scores in it
      // have not been sent yet (then it stays followed until they are).
      await db.runAsync('DELETE FROM rounds WHERE id = ? AND live = 1 AND dirty = 0', r.id);
      await db.runAsync(
        `INSERT OR IGNORE INTO rounds (id, owner_id, layout_id, course_name, hole_count, pars, started_at, finished_at,
                                       dirty, rev, shared) VALUES (?,?,?,?,?,?,?,?,0,0,1)`,
        r.id, myId, r.layout_id, r.course_name, r.hole_count, JSON.stringify(r.pars), r.started_at, r.finished_at,
      );
      for (const p of r.players) {
        await db.runAsync(
          'INSERT OR IGNORE INTO round_players (id, round_id, user_id, guest_name, name, position) VALUES (?,?,?,?,?,?)',
          p.id, r.id, p.is_me ? myId : (p.user_id ?? null), null, p.name, p.position,
        );
        for (const s of p.scores) {
          await db.runAsync(
            'INSERT OR IGNORE INTO scores (round_player_id, hole_number, strokes, updated_at) VALUES (?,?,?,?)',
            p.id, s.hole_number, s.strokes, s.updated_at,
          );
        }
      }
    }
  });
}

export async function wipeLocalData() {
  const db = await getDb();
  await db.execAsync(
    'DELETE FROM shots; DELETE FROM scores; DELETE FROM round_players; DELETE FROM rounds; DELETE FROM layouts; DELETE FROM friends;');
}

// ------------------------------------------------------------------- shots
// Throw tracking is for the owner's own seat in a round they score. It stays on the phone: no sync, no server.

export async function setTrackShots(roundId: string, on: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE rounds SET track_shots = ?, shots_dirty = shots_dirty + 1 WHERE id = ? AND shared = 0 AND live = 0', on ? 1 : 0, roundId);
}

export async function listShots(roundId: string): Promise<Shot[]> {
  const db = await getDb();
  return db.getAllAsync<Shot>(
    'SELECT hole_number AS hole, seq, kind, lat, lng, accuracy_m, taken_at FROM shots WHERE round_id = ? ORDER BY hole_number, seq',
    roundId);
}

/** Adds a shot at the end of a hole's list. A shot with no position (a missed throw, a penalty) passes `position: null`. */
export async function addShot(
  roundId: string, hole: number, kind: ShotKind, position: { lat: number; lng: number; accuracy: number | null } | null, now: string,
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ n: number | null }>(
      'SELECT MAX(seq) AS n FROM shots WHERE round_id = ? AND hole_number = ?', roundId, hole);
    await db.runAsync(
      'INSERT INTO shots (round_id, hole_number, seq, kind, lat, lng, accuracy_m, taken_at) VALUES (?,?,?,?,?,?,?,?)',
      roundId, hole, (row?.n ?? 0) + 1, kind, position?.lat ?? null, position?.lng ?? null, position?.accuracy ?? null, now);
    await db.runAsync('UPDATE rounds SET shots_dirty = shots_dirty + 1 WHERE id = ?', roundId);
  });
}

/** Removes the latest shot of a hole (a wrong tap). */
export async function undoLastShot(roundId: string, hole: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `DELETE FROM shots WHERE round_id = ? AND hole_number = ?
       AND seq = (SELECT MAX(seq) FROM shots WHERE round_id = ? AND hole_number = ?)`,
    roundId, hole, roundId, hole);
  await db.runAsync('UPDATE rounds SET shots_dirty = shots_dirty + 1 WHERE id = ?', roundId);
}

/** Own rounds (not shared, not queued for delete) with throw changes the server has not been told about. */
export async function listShotsDirtyRoundIds(ownerId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM rounds WHERE owner_id = ? AND shots_dirty > 0 AND pending_delete = 0 AND shared = 0 AND live = 0', ownerId);
  return rows.map((r) => r.id);
}

/** The shots of a round and the change counter they were read at (for markShotsSynced). */
export async function getShotsSource(roundId: string): Promise<{ shots: Shot[]; rev: number }> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ shots_dirty: number }>('SELECT shots_dirty FROM rounds WHERE id = ?', roundId);
  return { shots: await listShots(roundId), rev: row?.shots_dirty ?? 0 };
}

/** Clears the waiting flag only if nothing changed since the shots were read. */
export async function markShotsSynced(roundId: string, rev: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE rounds SET shots_dirty = 0 WHERE id = ? AND shots_dirty = ?', roundId, rev);
}

/**
 * Puts shots restored from the account onto a round that has none here (a new phone, a reinstall). A round that already has
 * shots, or changes waiting to be sent, is left alone: what is on this phone wins.
 */
export async function restoreShots(roundId: string, shots: Shot[]): Promise<void> {
  if (shots.length === 0) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const round = await db.getFirstAsync<{ shots_dirty: number }>('SELECT shots_dirty FROM rounds WHERE id = ?', roundId);
    const have = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM shots WHERE round_id = ?', roundId);
    if (!round || round.shots_dirty > 0 || (have?.n ?? 0) > 0) return;
    for (const x of shots) {
      await db.runAsync(
        'INSERT OR IGNORE INTO shots (round_id, hole_number, seq, kind, lat, lng, accuracy_m, taken_at) VALUES (?,?,?,?,?,?,?,?)',
        roundId, x.hole, x.seq, x.kind, x.lat, x.lng, x.accuracy_m, x.taken_at);
    }
    await db.runAsync('UPDATE rounds SET track_shots = 1 WHERE id = ?', roundId);
  });
}

/** The player's own finished rounds that have tapped throws, for the throw statistics. */
export async function listTrackedRounds(ownerId: string): Promise<TrackedRound[]> {
  const db = await getDb();
  const rounds = await db.getAllAsync<{ id: string; course_name: string; pars: string }>(
    `SELECT id, course_name, pars FROM rounds
      WHERE owner_id = ? AND finished_at IS NOT NULL AND pending_delete = 0 AND shared = 0 AND live = 0 AND track_shots = 1
      ORDER BY started_at`, ownerId);
  const out: TrackedRound[] = [];
  for (const r of rounds) {
    const shots = await listShots(r.id);
    if (shots.length > 0) out.push({ courseName: r.course_name, pars: JSON.parse(r.pars), shots });
  }
  return out;
}

// ------------------------------------------------------------ Garmin watch
/**
 * What the phone holds for the round a Garmin watch is scoring: the signed-in owner's own seat and its scores with the time
 * each was set. Null when there is no such round. A round that is read-only here, or waiting to be deleted, has no seat to score.
 */
export async function getWatchRoundState(ownerId: string, roundId: string): Promise<(WatchRoundState & { live: boolean }) | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<any>('SELECT * FROM rounds WHERE id = ? AND owner_id = ?', roundId, ownerId);
  if (!r) return null;
  const seat = await db.getFirstAsync<{ id: string }>('SELECT id FROM round_players WHERE round_id = ? AND user_id = ?', roundId, ownerId);
  const rows = seat
    ? await db.getAllAsync<{ hole_number: number; strokes: number; updated_at: string }>(
        'SELECT hole_number, strokes, updated_at FROM scores WHERE round_player_id = ?', seat.id)
    : [];
  const editable = !!seat && !r.pending_delete && !(r.shared && !r.live);
  const shotRows = await db.getAllAsync<{ hole_number: number; last: string }>(
    'SELECT hole_number, MAX(taken_at) AS last FROM shots WHERE round_id = ? GROUP BY hole_number', roundId);
  const everyShot = await db.getAllAsync<{ hole_number: number; taken_at: string }>(
    'SELECT hole_number, taken_at FROM shots WHERE round_id = ?', roundId);
  const allShotAt: Record<number, string[]> = {};
  for (const x of everyShot) (allShotAt[x.hole_number] ??= []).push(x.taken_at);
  return {
    roundId,
    holeCount: r.hole_count,
    finished: r.finished_at !== null,
    seatId: editable ? seat!.id : null,
    scores: Object.fromEntries(rows.map((s) => [s.hole_number, { strokes: s.strokes, updatedAt: s.updated_at }])),
    trackShots: !!r.track_shots,
    lastShotAt: Object.fromEntries(shotRows.map((x) => [x.hole_number, x.last])),
    allShotAt,
    live: !!r.live,
  };
}

/**
 * Writes what planWatchMessages decided. The watch's "finish" does not finish the round: it only notes that the watch is done, so
 * the player can check the scores and throws on the phone (a finished round cannot be edited) and finish it there.
 */
export async function applyWatchActions(roundId: string, actions: WatchAction[], live: boolean): Promise<void> {
  for (const a of actions) {
    if (a.kind === 'score') await setScore(a.seatId, roundId, a.hole, a.strokes, a.at);
    else if (a.kind === 'shot') await addShot(roundId, a.hole, a.shotKind, a.position, a.at);
    else if (a.kind === 'unshot') await removeShotAt(roundId, a.hole, a.at);
    else if (!live) await markWatchDone(roundId, a.at);
  }
}

/** Notes that the watch finished the round (the first time wins). The round itself stays open for review on the phone. */
export async function markWatchDone(roundId: string, at: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE rounds SET watch_done_at = COALESCE(watch_done_at, ?) WHERE id = ? AND finished_at IS NULL', at, roundId);
}

/** Removes the throw taken at this time on this hole (taken back on the watch). Nothing happens if there is none. */
export async function removeShotAt(roundId: string, hole: number, takenAt: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM shots WHERE round_id = ? AND hole_number = ? AND taken_at = ?', roundId, hole, takenAt);
  await db.runAsync('UPDATE rounds SET shots_dirty = shots_dirty + 1 WHERE id = ?', roundId);
}
