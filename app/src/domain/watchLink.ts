// The messages between the Discores phone app and its watch apps (Garmin and Apple Watch), and the rules for what the phone
// does with them — shared by both, since a message means the same thing regardless of which watch sent it (see
// sync/watchLink.ts). Pure: no phone APIs, no Bluetooth. The native modules only carry these messages; every decision is made
// here, where it can be tested. Garmin's side of the same contract is garmin/source/Protocol.mc (garmin/DESIGN.md explains the
// whole design); Apple Watch's is app/targets/watch/WatchProtocol.swift (no throw tracking there).
//
// Why so strict: a message from the watch is input from outside the app, so it is checked field by field before anything is
// written, and a score from the watch can never overwrite a newer one made on the phone (the watch may send a score late, after
// it was out of range, so "newest time wins" decides, not "last to arrive").

import { MAX_STROKES, MIN_STROKES } from './scoring';
import { MAX_HOLES, MAX_PAR, MIN_HOLES, MIN_PAR } from './pars';

export const PROTOCOL_VERSION = 1;

/** Phone to watch: begin scoring this round. The watch scores only the owner's own seat. */
export type StartMessage = { v: 1; t: 'start'; r: string; c: string; p: number[]; x: 0 | 1 };

/** Phone to watch: send me everything you have for this round again. The watch marks a score as sent once Garmin Connect has it,
 *  even when Discores was not running to receive it, so only the phone knows it is missing something. */
export type SyncMessage = { v: 1; t: 'sync'; r: string };

/** Watch to phone: "I am here", sent when the link comes up. `r` is the round the watch is scoring, or null. */
export type HelloMessage = { v: 1; t: 'hello'; r: string | null };
/** Watch to phone: the strokes for one hole, with the time (seconds since 1970) the player set them. */
export type ScoreMessage = { v: 1; t: 'score'; r: string; h: number; s: number; at: number };
/** Where the player stood for one throw, read from the watch's GPS at the moment they tapped Throw or Holed. */
export type WatchShotKind = 'throw' | 'holed' | 'penalty' | 'unknown';
export type ShotMessage = { v: 1; t: 'shot'; r: string; h: number; k: WatchShotKind; la: number | null; lo: number | null; ac: number | null; at: number };
/** Watch to phone: take back a throw the player tapped by mistake (the one taken at `at` on hole `h`). */
export type UnshotMessage = { v: 1; t: 'unshot'; r: string; h: number; at: number };
/** Watch to phone: the round is over. */
export type FinishMessage = { v: 1; t: 'finish'; r: string; at: number };

export type WatchMessage = HelloMessage | ScoreMessage | FinishMessage | ShotMessage | UnshotMessage;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The oldest time a watch message may carry (the start of 2020): anything earlier means the watch clock was never set. */
const EARLIEST_AT = 1_577_836_800;
/** How far ahead of the phone's clock a watch's time may be before the message is refused. */
const MAX_AHEAD_SECONDS = 24 * 60 * 60;
/** A position this uncertain is no use for measuring a throw, so the message is refused. */
const MAX_ACCURACY_M = 10_000;
/** The watch screen is small, so a course name is cut to this many characters. */
export const WATCH_NAME_LENGTH = 30;

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** What a watch message holds, or null when it is not a message of ours or any field is wrong. Never throws. */
export function parseWatchMessage(raw: unknown, nowSeconds: number): WatchMessage | null {
  if (!isRecord(raw) || raw.v !== PROTOCOL_VERSION) return null;
  const validTime = (at: unknown): at is number => isInt(at) && at >= EARLIEST_AT && at <= nowSeconds + MAX_AHEAD_SECONDS;
  switch (raw.t) {
    case 'hello':
      if (raw.r === null || raw.r === undefined) return { v: 1, t: 'hello', r: null };
      return typeof raw.r === 'string' && UUID.test(raw.r) ? { v: 1, t: 'hello', r: raw.r } : null;
    case 'score': {
      const { r, h, s, at } = raw;
      if (typeof r !== 'string' || !UUID.test(r)) return null;
      if (!isInt(h) || h < 1 || h > MAX_HOLES) return null;
      if (!isInt(s) || s < MIN_STROKES || s > MAX_STROKES) return null;
      if (!validTime(at)) return null;
      return { v: 1, t: 'score', r, h, s, at };
    }
    case 'shot': {
      const { r, h, k, la, lo, ac, at } = raw;
      if (typeof r !== 'string' || !UUID.test(r) || !isInt(h) || h < 1 || h > MAX_HOLES || !validTime(at)) return null;
      if (k !== 'throw' && k !== 'holed' && k !== 'penalty' && k !== 'unknown') return null;
      if (k === 'penalty' || k === 'unknown') return { v: 1, t: 'shot', r, h, k, la: null, lo: null, ac: null, at };
      // a throw or the holed tap is only worth keeping with a real position
      if (!isNum(la) || la < -90 || la > 90 || !isNum(lo) || lo < -180 || lo > 180) return null;
      const accuracy = ac === null || ac === undefined ? null : isNum(ac) && ac >= 0 && ac <= MAX_ACCURACY_M ? ac : undefined;
      if (accuracy === undefined) return null;
      return { v: 1, t: 'shot', r, h, k, la, lo, ac: accuracy, at };
    }
    case 'unshot': {
      const { r, h, at } = raw;
      if (typeof r !== 'string' || !UUID.test(r) || !isInt(h) || h < 1 || h > MAX_HOLES || !validTime(at)) return null;
      return { v: 1, t: 'unshot', r, h, at };
    }
    case 'finish': {
      const { r, at } = raw;
      if (typeof r !== 'string' || !UUID.test(r) || !validTime(at)) return null;
      return { v: 1, t: 'finish', r, at };
    }
    default:
      return null;
  }
}

/** The message that starts a round on the watch, or null when the round cannot be shown there. */
export function buildStartMessage(round: { id: string; courseName: string; pars: number[]; trackThrows?: boolean }): StartMessage | null {
  if (!UUID.test(round.id)) return null;
  if (round.pars.length < MIN_HOLES || round.pars.length > MAX_HOLES) return null;
  if (round.pars.some((p) => !isInt(p) || p < MIN_PAR || p > MAX_PAR)) return null;
  const name = round.courseName.replace(/\s+/g, ' ').trim().slice(0, WATCH_NAME_LENGTH).trim();
  return { v: 1, t: 'start', r: round.id, c: name || 'Round', p: [...round.pars], x: round.trackThrows ? 1 : 0 };
}

/** The message that asks the watch to send this round again, or null when the id is not one the watch can know. */
export function buildSyncMessage(roundId: string): SyncMessage | null {
  return UUID.test(roundId) ? { v: 1, t: 'sync', r: roundId } : null;
}

/** What the phone has for the round a watch message is about. */
export type WatchRoundState = {
  roundId: string;
  holeCount: number;
  finished: boolean;
  /** The owner's own seat in this round, or null when the phone has none to score (someone else's round, a deleted one). */
  seatId: string | null;
  /** The scores on that seat, by hole, with when each was last set (ISO). */
  scores: Record<number, { strokes: number; updatedAt: string }>;
  /** The player agreed on the phone to track throws this round. Without it, throw positions from the watch are ignored. */
  trackShots: boolean;
  /** The time (ISO) of the newest throw already stored for each hole. */
  lastShotAt: Record<number, string>;
  /** The time (ISO) of every throw stored, by hole, so a throw taken back can be found. */
  allShotAt?: Record<number, string[]>;
};

export type WatchAction =
  | { kind: 'score'; seatId: string; hole: number; strokes: number; at: string }
  | { kind: 'shot'; hole: number; shotKind: WatchShotKind; position: { lat: number; lng: number; accuracy: number | null } | null; at: string }
  | { kind: 'unshot'; hole: number; at: string }
  | { kind: 'finish'; at: string };

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

/**
 * What to do with a batch of watch messages for one round, in the order to do it. Rules:
 *   - only messages about this round count, and only when the phone has the owner's seat for it;
 *   - a finished round is left alone;
 *   - per hole only the newest score in the batch is used, and only if it is newer than the score already there, so sending
 *     the same message twice (the watch retries until it is sure) changes nothing and a stale one never wins;
 *   - a hole past the end of the round is ignored;
 *   - the first finish wins, like the server's rule for finishing twice;
 *   - a time ahead of the phone's clock is held back to the phone's clock, so a fast watch cannot win every later tie.
 */
export function planWatchMessages(state: WatchRoundState, messages: WatchMessage[], nowSeconds: number): WatchAction[] {
  if (state.seatId === null || state.finished) return [];
  const newest = new Map<number, ScoreMessage>();
  let finishAt: number | null = null;
  for (const m of messages) {
    if (m.t === 'score' && m.r === state.roundId && m.h <= state.holeCount) {
      const best = newest.get(m.h);
      if (!best || m.at >= best.at) newest.set(m.h, m);
    } else if (m.t === 'finish' && m.r === state.roundId) {
      finishAt = finishAt === null ? m.at : Math.min(finishAt, m.at);
    }
  }
  const actions: WatchAction[] = [];
  if (state.trackShots) {
    // Oldest first, and only throws newer than the newest already stored for the hole: a repeat, or a late one that would
    // land out of order and spoil a throw's length, changes nothing.
    const shots = messages
      .filter((m): m is ShotMessage => m.t === 'shot' && m.r === state.roundId && m.h <= state.holeCount)
      .sort((a, b) => a.at - b.at);
    const taken = (m: { h: number; at: number }) => `${m.h}@${Math.min(m.at, nowSeconds)}`;
    // A throw taken back in the same batch cancels out; one taken back that is already stored is removed.
    const takenBack = new Set(
      messages.filter((m): m is UnshotMessage => m.t === 'unshot' && m.r === state.roundId && m.h <= state.holeCount).map(taken));
    const inBatch = new Set(shots.map(taken));
    for (const key of takenBack) {
      if (inBatch.has(key)) continue;
      const [hole, at] = key.split('@').map(Number);
      if (state.allShotAt?.[hole]?.includes(iso(at))) actions.push({ kind: 'unshot', hole, at: iso(at) });
    }
    const newestKept = new Map<number, number>();
    for (const m of shots) {
      if (takenBack.has(taken(m))) continue;
      const stored = state.lastShotAt[m.h] ? Date.parse(state.lastShotAt[m.h]) / 1000 : -Infinity;
      const at = Math.min(m.at, nowSeconds);
      if (Math.max(stored, newestKept.get(m.h) ?? -Infinity) >= at) continue;
      newestKept.set(m.h, at);
      actions.push({
        kind: 'shot', hole: m.h, shotKind: m.k, at: iso(at),
        position: m.la === null || m.lo === null ? null : { lat: m.la, lng: m.lo, accuracy: m.ac },
      });
    }
  }
  for (const [hole, m] of [...newest.entries()].sort((a, b) => a[0] - b[0])) {
    const at = Math.min(m.at, nowSeconds);
    const existing = state.scores[hole];
    if (existing && Date.parse(existing.updatedAt) / 1000 >= at) continue;
    actions.push({ kind: 'score', seatId: state.seatId, hole, strokes: m.s, at: iso(at) });
  }
  if (finishAt !== null) actions.push({ kind: 'finish', at: iso(Math.min(finishAt, nowSeconds)) });
  return actions;
}
