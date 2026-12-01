// The weekly website traffic section: totals per site and the pages and referrers behind them, from GoatCounter's API.
// Pure (fetching is injected), so it is tested; traffic-digest.js is the command that runs it.
//
// All the GitHub Pages sites share one GoatCounter site, so a site is a path prefix: /Discores/, /MadMinute/, ...
// What is counted is page views. GoatCounter keeps no personal data, and neither does this report.

const SITES = [
  { name: 'Discores', prefix: '/Discores/' },
  { name: 'Mad Minute', prefix: '/MadMinute/' },
  { name: 'AFT Score Calculator', prefix: '/ACFTScoreCalculatorFrontend/' },
  { name: 'Diagonal Duel', prefix: '/DiagonalDuelFrontend/' },
  { name: 'FrameOn', prefix: '/frameon/' },
];

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PAGES_OF_RESULTS = 20; // 100 paths each: far more than these sites have
const TOP_PAGES = 3;
const TOP_REFERRERS = 3;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** "▲ 3", "▼ 2" or "same", against last week. */
function change(now, before) {
  const d = num(now) - num(before);
  if (d === 0) return 'same';
  return `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}`;
}

/** Start of the hour, as GoatCounter wants its times ("should be rounded to the hour"). */
function hourFloor(date) {
  const d = new Date(date);
  d.setUTCMinutes(0, 0, 0);
  return d;
}

/** The two windows: the 7 days up to `now` (to the hour) and the 7 days before. */
function windows(now = new Date()) {
  const end = hourFloor(now);
  const start = new Date(end.getTime() - WEEK_MS);
  const prevStart = new Date(start.getTime() - WEEK_MS);
  return { this: { start, end }, prev: { start: prevStart, end: start } };
}

const iso = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Every path with its page views in a window, following GoatCounter's pagination. `client.hits(params)` returns { hits, more }. */
async function allPaths(client, win) {
  const seen = [];
  const exclude = [];
  for (let i = 0; i < MAX_PAGES_OF_RESULTS; i++) {
    const params = { start: iso(win.start), end: iso(win.end), limit: 100 };
    if (exclude.length) params.exclude_paths = exclude.join(',');
    const res = await client.hits(params);
    for (const h of res.hits || []) {
      if (h.event) continue; // events are not page views
      seen.push({ path: h.path, id: h.path_id, count: num(h.count) });
      exclude.push(h.path_id);
    }
    if (!res.more || !(res.hits || []).length) break;
  }
  return seen;
}

/** Page views for one site (path prefix) out of the list of all paths. */
function forSite(paths, prefix) {
  const mine = paths.filter((p) => p.path.startsWith(prefix));
  return { total: mine.reduce((sum, p) => sum + p.count, 0), pages: [...mine].sort((a, b) => b.count - a.count) };
}

/** The top referrers behind a site's top pages, merged by name; an empty name is direct traffic. */
async function referrersFor(client, pages, win) {
  const merged = new Map();
  for (const page of pages.slice(0, TOP_PAGES)) {
    const res = await client.refs(page.id, { start: iso(win.start), end: iso(win.end), limit: 10 });
    for (const r of res.refs || []) {
      const name = (r.name || '').trim() || '(direct)';
      merged.set(name, (merged.get(name) || 0) + num(r.count));
    }
  }
  return [...merged.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_REFERRERS);
}

/** Collects the numbers for every site. */
async function collect(client, { now = new Date(), sites = SITES } = {}) {
  const win = windows(now);
  const [thisPaths, prevPaths] = [await allPaths(client, win.this), await allPaths(client, win.prev)];
  const result = [];
  for (const site of sites) {
    const current = forSite(thisPaths, site.prefix);
    const before = forSite(prevPaths, site.prefix);
    const referrers = current.total > 0 ? await referrersFor(client, current.pages, win.this) : [];
    result.push({ name: site.name, prefix: site.prefix, now: current.total, before: before.total, pages: current.pages.slice(0, TOP_PAGES), referrers });
  }
  return { end: win.this.end, sites: result };
}

function clean(text) {
  // Page paths come from visitors' address bars; keep them from breaking the Markdown.
  return String(text).replace(/[|`<>\r\n]/g, ' ').slice(0, 80);
}

/** The Markdown section for the weekly message. */
function formatDigest(data) {
  const lines = [
    '### Website page views',
    '',
    '| Site | This week | Last week | Change |',
    '| --- | ---: | ---: | --- |',
    ...data.sites.map((s) => `| ${s.name} | ${s.now} | ${s.before} | ${change(s.now, s.before)} |`),
    '',
  ];
  for (const s of data.sites.filter((x) => x.now > 0)) {
    const pages = s.pages.map((p) => `\`${clean(p.path)}\` (${p.count})`).join(', ');
    const refs = s.referrers.length ? s.referrers.map(([name, count]) => `${clean(name)} (${count})`).join(', ') : 'none recorded';
    lines.push(`- **${s.name}:** top pages ${pages}; from ${refs}`);
  }
  lines.push('', '_Page views counted by GoatCounter (no cookies, no personal data). Ad blockers hide some visits, so these are a floor._');
  return lines.join('\n');
}

module.exports = { SITES, change, windows, iso, allPaths, forSite, referrersFor, collect, formatDigest };
