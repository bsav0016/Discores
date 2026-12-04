// Throw positions and the account (migration 0040). Own rounds only; a guest has no account, so nothing is sent.
//
// Best effort, like pars suggestions: nothing here may get in the way of scoring or syncing. Shots that cannot be sent stay
// marked and are tried again on the next sync.

import type { Shot, ShotKind } from '@/domain/shots';

export type ShotsSyncDeps = {
  /** Own rounds with throw changes the server has not been told about. */
  listDirty: () => Promise<string[]>;
  getSource: (roundId: string) => Promise<{ shots: Shot[]; rev: number }>;
  /** Calls sync_shots(): replaces the server's copy of this round's shots. */
  push: (roundId: string, shots: Shot[]) => Promise<{ result: string | null; error: unknown | null }>;
  markSynced: (roundId: string, rev: number) => Promise<void>;
};

export type ShotsSyncSummary = { sent: number; kept: number };

// 'ok': stored. 'deleted': the round was deleted, so there is nothing to keep. 'not_found': the round is not on the server
// yet (its own push failed or has not run), so the shots wait for the next sync. Anything else (offline, signed out) waits too.
const DONE = new Set(['ok', 'deleted']);

export async function pushShots(deps: ShotsSyncDeps): Promise<ShotsSyncSummary> {
  const summary: ShotsSyncSummary = { sent: 0, kept: 0 };
  for (const id of await deps.listDirty()) {
    try {
      const { shots, rev } = await deps.getSource(id);
      const { result, error } = await deps.push(id, shots);
      if (error || !result || !DONE.has(result)) {
        summary.kept++;
        continue;
      }
      await deps.markSynced(id, rev);
      summary.sent++;
    } catch {
      summary.kept++; // offline or transient
    }
  }
  return summary;
}

/** The fields sync_shots() reads. */
export function shotsPayload(shots: Shot[]) {
  return shots.map((s) => ({
    hole: s.hole, seq: s.seq, kind: s.kind, lat: s.lat, lng: s.lng, accuracy_m: s.accuracy_m, taken_at: s.taken_at,
  }));
}

const KINDS = new Set<ShotKind>(['throw', 'penalty', 'unknown', 'holed']);

type RemoteShot = {
  round_id: string; hole_number: number; seq: number; kind: string; lat: number | null; lng: number | null;
  accuracy_m: number | null; taken_at: string;
};

/** Groups the rows the server returned by round, dropping any row that is not well formed. */
export function groupRemoteShots(rows: unknown): Map<string, Shot[]> {
  const out = new Map<string, Shot[]>();
  if (!Array.isArray(rows)) return out;
  for (const r of rows as RemoteShot[]) {
    if (!r || typeof r.round_id !== 'string' || !KINDS.has(r.kind as ShotKind)
      || !Number.isInteger(r.hole_number) || !Number.isInteger(r.seq) || typeof r.taken_at !== 'string') continue;
    const list = out.get(r.round_id) ?? [];
    list.push({
      hole: r.hole_number, seq: r.seq, kind: r.kind as ShotKind, lat: r.lat ?? null, lng: r.lng ?? null,
      accuracy_m: r.accuracy_m ?? null, taken_at: r.taken_at,
    });
    out.set(r.round_id, list);
  }
  return out;
}
