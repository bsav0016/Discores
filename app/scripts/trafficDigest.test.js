const { SITES, change, windows, iso, allPaths, forSite, referrersFor, collect, formatDigest } = require('./trafficDigest');

const NOW = new Date('2026-12-07T14:23:45Z');

// Shapes follow GoatCounter's OpenAPI file: hits = { hits: [{ path, path_id, count, event }], more }, refs = { refs: [{ name, count }] }.
function fakeClient({ thisWeek = [], prevWeek = [], refs = {}, pageSize = 100 } = {}) {
  const calls = { hits: [], refs: [] };
  return {
    calls,
    async hits(params) {
      calls.hits.push(params);
      const all = params.start === iso(windows(NOW).this.start) ? thisWeek : prevWeek;
      const excluded = new Set((params.exclude_paths || '').split(',').filter(Boolean).map(Number));
      const left = all.filter((h) => !excluded.has(h.path_id));
      return { hits: left.slice(0, pageSize), more: left.length > pageSize };
    },
    async refs(pathId, params) {
      calls.refs.push({ pathId, params });
      return { refs: refs[pathId] || [] };
    },
  };
}

const hit = (path, id, count, extra = {}) => ({ path, path_id: id, count, event: false, ...extra });

describe('windows', () => {
  it('are the 7 days up to the hour, and the 7 before', () => {
    const w = windows(NOW);
    expect(iso(w.this.end)).toBe('2026-12-07T14:00:00Z');
    expect(iso(w.this.start)).toBe('2026-11-30T14:00:00Z');
    expect(iso(w.prev.start)).toBe('2026-11-23T14:00:00Z');
    expect(w.prev.end).toEqual(w.this.start);
  });
});

describe('change', () => {
  it('says up, down or same', () => {
    expect(change(5, 2)).toBe('▲ 3');
    expect(change(1, 4)).toBe('▼ 3');
    expect(change(2, 2)).toBe('same');
    expect(change(undefined, null)).toBe('same');
  });
});

describe('forSite', () => {
  const paths = [
    { path: '/Discores/', id: 1, count: 10 },
    { path: '/Discores/courses/nc.html', id: 2, count: 4 },
    { path: '/DiscoresOther/', id: 3, count: 99 },
    { path: '/MadMinute/', id: 4, count: 7 },
  ];

  it('sums only the pages under the site and sorts them by views', () => {
    const d = forSite(paths, '/Discores/');
    expect(d.total).toBe(14);
    expect(d.pages.map((p) => p.path)).toEqual(['/Discores/', '/Discores/courses/nc.html']);
  });

  it('is zero for a site with no views', () => {
    expect(forSite(paths, '/frameon/')).toEqual({ total: 0, pages: [] });
  });
});

describe('allPaths', () => {
  it('skips events and follows the pagination by excluding what it has seen', async () => {
    const client = fakeClient({
      thisWeek: [hit('/a/', 1, 5), hit('/b/', 2, 4), hit('/c/', 3, 3), hit('/event', 4, 9, { event: true })],
      pageSize: 2,
    });
    const paths = await allPaths(client, windows(NOW).this);
    expect(paths.map((p) => p.path)).toEqual(['/a/', '/b/', '/c/']);
    expect(client.calls.hits.length).toBe(2);
    expect(client.calls.hits[1].exclude_paths).toBe('1,2');
    expect(client.calls.hits[0]).toMatchObject({ start: '2026-11-30T14:00:00Z', end: '2026-12-07T14:00:00Z', limit: 100 });
  });

  it('stops on an empty page even if the API says there is more', async () => {
    const client = { hits: jest.fn().mockResolvedValue({ hits: [], more: true }) };
    expect(await allPaths(client, windows(NOW).this)).toEqual([]);
    expect(client.hits).toHaveBeenCalledTimes(1);
  });
});

describe('referrersFor', () => {
  it('merges the referrers of the top three pages, names direct traffic and keeps the top three', async () => {
    const client = fakeClient({
      refs: {
        1: [{ name: 'google.com', count: 5 }, { name: '', count: 3 }],
        2: [{ name: 'google.com', count: 2 }, { name: 'reddit.com', count: 4 }],
        3: [{ name: 'a.com', count: 1 }],
        4: [{ name: 'never-asked.com', count: 100 }],
      },
    });
    const pages = [1, 2, 3, 4].map((id) => ({ id, path: `/p${id}/`, count: 10 - id }));
    const top = await referrersFor(client, pages, windows(NOW).this);
    expect(top).toEqual([['google.com', 7], ['reddit.com', 4], ['(direct)', 3]]);
    expect(client.calls.refs.map((c) => c.pathId)).toEqual([1, 2, 3]);
  });
});

describe('collect and formatDigest', () => {
  const client = () =>
    fakeClient({
      thisWeek: [hit('/Discores/', 1, 30), hit('/Discores/faq.html', 2, 5), hit('/MadMinute/', 3, 12)],
      prevWeek: [hit('/Discores/', 1, 20), hit('/MadMinute/', 3, 20)],
      refs: { 1: [{ name: 'google.com', count: 20 }], 3: [{ name: 'bing.com', count: 2 }] },
    });

  it('totals each site against last week, and asks for referrers only where there were views', async () => {
    const c = client();
    const data = await collect(c, { now: NOW });
    const byName = Object.fromEntries(data.sites.map((s) => [s.name, s]));
    expect([byName.Discores.now, byName.Discores.before]).toEqual([35, 20]);
    expect([byName['Mad Minute'].now, byName['Mad Minute'].before]).toEqual([12, 20]);
    expect(byName.FrameOn).toMatchObject({ now: 0, before: 0, referrers: [] });
    expect(c.calls.refs.every((r) => [1, 2, 3].includes(r.pathId))).toBe(true);
  });

  it('writes a table with every site, changes, top pages and referrers', async () => {
    const text = formatDigest(await collect(client(), { now: NOW }));
    expect(text).toContain('### Website page views');
    expect(text).toContain('| Discores | 35 | 20 | ▲ 15 |');
    expect(text).toContain('| Mad Minute | 12 | 20 | ▼ 8 |');
    expect(text).toContain('| FrameOn | 0 | 0 | same |');
    expect(text).toContain('- **Discores:** top pages `/Discores/` (30), `/Discores/faq.html` (5); from google.com (20)');
    expect(text).not.toContain('- **FrameOn:**');
    expect(text).toContain('a floor');
  });

  it('cannot be broken by a hostile path', () => {
    const text = formatDigest({
      sites: [{ name: 'Discores', now: 1, before: 0, pages: [{ path: '/Discores/`|<script>\nx', count: 1 }], referrers: [['evil|site\n', 1]] }],
    });
    expect(text.split('\n').filter((l) => l.startsWith('- **Discores:**')).length).toBe(1);
    expect(text).not.toContain('<script>');
  });

  it('covers all five sites', () => {
    expect(SITES.map((s) => s.prefix)).toEqual(['/Discores/', '/MadMinute/', '/ACFTScoreCalculatorFrontend/', '/DiagonalDuelFrontend/', '/frameon/']);
  });
});
