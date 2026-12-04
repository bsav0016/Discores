import type { Shot } from '@/domain/shots';
import { groupRemoteShots, pushShots, shotsPayload, type ShotsSyncDeps } from './shots';

const shot = (seq: number): Shot => ({
  hole: 1, seq, kind: 'throw', lat: 40, lng: -75, accuracy_m: 5, taken_at: '2026-12-04T10:00:00Z',
});

function deps(over: Partial<ShotsSyncDeps> & { answers?: Record<string, { result: string | null; error: unknown | null }> } = {}) {
  const synced: [string, number][] = [];
  const pushed: string[] = [];
  const d: ShotsSyncDeps = {
    listDirty: async () => ['r1', 'r2'],
    getSource: async (id) => ({ shots: [shot(1)], rev: id === 'r1' ? 3 : 7 }),
    push: async (id) => {
      pushed.push(id);
      return over.answers?.[id] ?? { result: 'ok', error: null };
    },
    markSynced: async (id, rev) => void synced.push([id, rev]),
    ...over,
  };
  return { d, synced, pushed };
}

describe('pushShots', () => {
  it('sends every round with waiting changes and clears each at the revision it read', async () => {
    const { d, synced } = deps();
    expect(await pushShots(d)).toEqual({ sent: 2, kept: 0 });
    expect(synced).toEqual([['r1', 3], ['r2', 7]]);
  });

  it('keeps a round whose own push has not reached the server yet, and carries on with the others', async () => {
    const { d, synced } = deps({ answers: { r1: { result: 'not_found', error: null } } });
    expect(await pushShots(d)).toEqual({ sent: 1, kept: 1 });
    expect(synced).toEqual([['r2', 7]]);
  });

  it('counts a deleted round as done (nothing to keep)', async () => {
    const { d, synced } = deps({ answers: { r1: { result: 'deleted', error: null }, r2: { result: 'deleted', error: null } } });
    expect(await pushShots(d)).toEqual({ sent: 2, kept: 0 });
    expect(synced).toHaveLength(2);
  });

  it('keeps everything when offline, signed out, or the server refuses', async () => {
    const { d, synced } = deps({ answers: { r1: { result: null, error: { message: 'offline' } }, r2: { result: 'not_signed_in', error: null } } });
    expect(await pushShots(d)).toEqual({ sent: 0, kept: 2 });
    expect(synced).toEqual([]);
  });

  it('survives a thrown network error and tries the next round', async () => {
    let calls = 0;
    const { d } = deps({ push: async () => { if (calls++ === 0) throw new Error('network'); return { result: 'ok', error: null }; } });
    expect(await pushShots(d)).toEqual({ sent: 1, kept: 1 });
  });

  it('does nothing when nothing is waiting', async () => {
    const { d, pushed } = deps({ listDirty: async () => [] });
    expect(await pushShots(d)).toEqual({ sent: 0, kept: 0 });
    expect(pushed).toEqual([]);
  });
});

describe('shotsPayload', () => {
  it('sends only the fields the server reads', () => {
    expect(Object.keys(shotsPayload([shot(1)])[0]).sort()).toEqual(['accuracy_m', 'hole', 'kind', 'lat', 'lng', 'seq', 'taken_at']);
  });
});

describe('groupRemoteShots', () => {
  const row = (round_id: string, seq: number, extra: object = {}) => ({
    round_id, hole_number: 2, seq, kind: 'throw', lat: 1, lng: 2, accuracy_m: 4, taken_at: '2026-12-04T10:00:00Z', ...extra,
  });
  it('groups rows by round and maps the column names', () => {
    const grouped = groupRemoteShots([row('a', 1), row('a', 2), row('b', 1)]);
    expect(grouped.get('a')?.map((s) => s.seq)).toEqual([1, 2]);
    expect(grouped.get('a')?.[0]).toMatchObject({ hole: 2, kind: 'throw', lat: 1, lng: 2, accuracy_m: 4 });
    expect(grouped.get('b')).toHaveLength(1);
  });
  it('drops rows that are not well formed and ignores a non-list', () => {
    const grouped = groupRemoteShots([row('a', 1, { kind: 'teleport' }), row('a', 2, { seq: 'x' }), null, row('a', 3, { lat: null, lng: null })]);
    expect(grouped.get('a')?.map((s) => s.seq)).toEqual([3]);
    expect(groupRemoteShots({ nope: true }).size).toBe(0);
  });
});
