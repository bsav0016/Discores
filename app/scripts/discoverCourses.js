// Pure logic for discovering disc golf courses that no structured data source (Overture, OSM, Foursquare) has found yet, by
// web search instead of a map dataset. This is a much lower-trust source than the others: a search result can be wrong or
// invented, and unlike the enrichment job (which accepts one good source about a course it already knows exists), proposing
// a brand-new course is a much bigger claim, so it needs two independent sources before it is even proposed. Nothing here
// writes to the database - every candidate goes into a review file for the owner to check by hand, the same way an Overture
// or OSM refresh is loaded: through the SQL editor, never automatically.
const { publicSettings } = require('./courseResearch');

// udisc.com and dgcoursereview.com both forbid Claude's crawler in robots.txt. A search result that only points at one of
// them is still a fine lead - it says a course probably exists - but it can never be one of the two required sources.
const BLOCKED_SOURCE_HOSTS = ['udisc.com', 'dgcoursereview.com'];
const MAX_CANDIDATES = 40;   // a sanity cap per answer; a state with more than this in one answer is not a trustworthy answer

const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u) && u.length <= 500;

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; }
}

/** Distance in meters between two {lat, lng} points (haversine). */
function metersBetween(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Loose match for telling courses apart by name: lowercase, drop punctuation and the generic words almost every course's
    name repeats, so "Smith Park DGC" and "Smith Park Disc Golf Course" compare equal. */
function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/['’]/g, '')   // "O'Brien" -> "obrien", not "o brien": an apostrophe joins rather than separates
    .replace(/disc golf course|disc golf park|disc golf complex|disc golf|frisbee golf|\bdgc\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Every batch run by hand this session found the model's own lat/lng a liability, not a help: almost every
// coordinate it gave came with its own disclaimer ("approximate", "rough estimate", "coordinates come from a search
// snippet I didn't open") and had to be thrown out and re-geocoded from the address or place name anyway. So the
// model is no longer asked for coordinates at all - only `address` (a street address, or the named place when there
// is no street address) - and geocode() below resolves a real position from that, in code, every time.
const UNOPENED_PATTERN =
  /under construction|still being built|not yet open|has(?:n.t| not) opened|not confirm(?:ed)? (?:it|the course) (?:is|has) open|opening (?:is )?(?:planned|only planned)|coming soon|still (?:under|in) (?:construction|development)|did not confirm it has opened|should (?:check|confirm) (?:it|whether) (?:has|is) open(?:ed)?/i;

/** Whether a candidate's own name or note admits the course is not confirmed open yet - "planned," "under
    construction," "opening is only planned for [a future date]," and so on. The discovery prompts already tell the
    model not to propose these, but Middle Park (Mansfield, OH) proposed exactly this on 2026-12-10 anyway ("still
    under construction... I did not confirm it has opened"), so it is enforced in code too rather than trusted. */
function looksUnopened(candidate) {
  const text = `${(candidate && candidate.name) || ''} ${(candidate && candidate.note) || ''}`;
  return UNOPENED_PATTERN.test(text);
}

/** The problem with one candidate, or null when it is worth proposing. */
function problemWith(candidate) {
  if (!candidate || typeof candidate !== 'object') return 'not an object';
  if (typeof candidate.name !== 'string' || !candidate.name.trim() || candidate.name.length > 80) return 'name must be 1 to 80 characters';
  if (typeof candidate.area !== 'string' || !candidate.area.trim() || candidate.area.length > 80) return 'area must be 1 to 80 characters';
  if (candidate.address !== null && candidate.address !== undefined) {
    if (typeof candidate.address !== 'string' || !candidate.address.trim() || candidate.address.length > 160) {
      return 'address must be 1 to 160 characters, or null';
    }
  }
  if (!Array.isArray(candidate.sources) || candidate.sources.length < 2 || candidate.sources.length > 5 || !candidate.sources.every(isHttps)) {
    return 'sources needs 2 to 5 https links';
  }
  const blocked = candidate.sources.map(hostOf).find((h) => BLOCKED_SOURCE_HOSTS.includes(h));
  if (blocked) return `a source cannot be ${blocked} (it blocks Claude's crawler - a lead, never a source)`;
  if (new Set(candidate.sources).size !== candidate.sources.length) return 'the sources must be different pages';
  if (candidate.note !== undefined && typeof candidate.note !== 'string') return 'note must be text';
  if (looksUnopened(candidate)) return 'not confirmed open yet (planned, under construction, or similar)';
  return null;
}

/** Whether `candidate` is probably one of `liveCourses` already in the database: within 400 m regardless of name, or the
    same name within 5 km - the same thresholds the Overture and OSM refresh scripts use, for the same reason (a course
    moved slightly between datasets, or mapped twice under a near-identical name). With no lat/lng on either side, falls
    back to a plain name-and-area match, since there is nothing else to go on. */
function looksLikeDuplicate(candidate, liveCourses) {
  const name = normalizeName(candidate.name);
  for (const live of liveCourses || []) {
    const sameName = !!name && name === normalizeName(live.name);
    if (candidate.lat != null && candidate.lng != null && live.lat != null && live.lng != null) {
      const m = metersBetween({ lat: candidate.lat, lng: candidate.lng }, { lat: live.lat, lng: live.lng });
      if (m <= 400 || (sameName && m <= 5000)) return true;
    } else if (sameName && String(candidate.area || '').toLowerCase() === String(live.area || '').toLowerCase()) {
      return true;
    }
  }
  return false;
}

/**
 * The candidates in a model's answer: the last fenced json block if there is one, else the outermost [ ... ]. The same
 * extraction the enrichment job uses (courseResearch.js's extractFindings) - copied rather than imported, so a change to
 * one prompt's answer format never silently changes how the other is parsed.
 */
function extractCandidates(text) {
  const answer = String(text || '');
  const fenced = [...answer.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter((b) => b.startsWith('['));
  let candidate = fenced.length ? fenced[fenced.length - 1] : null;
  if (candidate === null) {
    const start = answer.indexOf('[');
    const end = answer.lastIndexOf(']');
    if (start === -1 || end <= start) throw new Error('No list of candidates in the answer.');
    candidate = answer.slice(start, end + 1);
  }
  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new Error('The candidates in the answer are not valid JSON.');
  }
  if (!Array.isArray(parsed)) throw new Error('The candidates must be a list.');
  return parsed;
}

/** Splits an answer's candidates into ones worth a human look and ones dropped, with why: a bad shape, a blocked source, a
    repeat within the same answer, or a likely duplicate of a course already in the database. Never throws on a candidate's
    own problem - only a malformed list (not an array at all) is an error, since that means the answer itself is unusable. */
function reviewCandidates(candidates, liveCourses) {
  if (!Array.isArray(candidates)) throw new Error('The candidates must be a list.');
  const proposed = [];
  const dropped = [];
  const seen = new Set();
  for (const c of candidates.slice(0, MAX_CANDIDATES)) {
    const problem = problemWith(c);
    if (problem) { dropped.push({ name: c && c.name, problem }); continue; }
    const key = `${normalizeName(c.name)}|${String(c.area).toLowerCase()}`;
    if (seen.has(key)) { dropped.push({ name: c.name, problem: 'a second candidate with the same name and area' }); continue; }
    if (looksLikeDuplicate(c, liveCourses)) { dropped.push({ name: c.name, problem: 'looks like a course already in the database' }); continue; }
    seen.add(key);
    // The note is explanatory metadata, not part of the trust decision - an overlong one is trimmed rather than a reason
    // to throw away an otherwise good, well-sourced candidate.
    proposed.push(typeof c.note === 'string' && c.note.length > 300 ? { ...c, note: c.note.slice(0, 297) + '...' } : c);
  }
  return { proposed, dropped };
}

/** "(lng,lat)" from a Postgres point, or null (same shape courseSite.js's parsePoint reads). */
function parsePoint(value) {
  const m = typeof value === 'string' && value.match(/^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/);
  return m ? { lat: Number(m[2]), lng: Number(m[1]) } : null;
}

/** Rough bounding box for the US and its territories (CONUS, Alaska, Hawaii, Puerto Rico): wide enough to never
    exclude a real US course, but tight enough to exclude Europe. The courses table has no country column, and a
    handful of two-letter US state codes collide with ISO country codes already used elsewhere in the same `area`
    text (DE/Germany is a confirmed case: Delaware and German courses both end in ", DE"), so a row with a position
    that is obviously not in the US or its territories is excluded from state lookups even though its area matches. */
function looksOutsideUs({ lat, lng }) {
  if (lat == null || lng == null) return false;   // nothing to go on - never exclude for lack of a position
  return lat < 17 || lat > 72 || lng < -180 || lng > -65;
}

/** Every live course whose area ends in `, <stateCode>` (case insensitive), with a position when it has one - enough for the
    prompt's "do not propose these again" list and for de-duplication. Reads the courses table the same way every other
    script here does: the public anon key, 1000 rows a page. */
async function liveCoursesInState(stateCode, { settings = publicSettings(), fetchImpl = fetch } = {}) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetchImpl(`${settings.url}/rest/v1/courses?select=name,area,exact_location&order=id&limit=1000&offset=${offset}`, {
      headers: { apikey: settings.key, Authorization: `Bearer ${settings.key}` },
    });
    if (!res.ok) throw new Error(`courses: HTTP ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const pattern = new RegExp(',\\s*' + stateCode + '\\b', 'i');
  return rows
    .filter((r) => pattern.test(r.area || ''))
    .map((r) => ({ name: r.name, area: r.area, ...(parsePoint(r.exact_location) || { lat: null, lng: null }) }))
    .filter((r) => !looksOutsideUs(r));
}

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_USER_AGENT = 'Discores-course-research/1.0 (contact: savidgeapps@gmail.com)';

/** The leading house number in a street address ("98 Greenridge Rd" -> "98"), or null when the address does not
    start with one (a named place like "Independence Park" never has one, and that is fine - it just means a hit is
    only trusted by name, not by number). */
function expectedHouseNumber(address) {
  const m = typeof address === 'string' && address.match(/^(\d+[a-zA-Z]?)\b/);
  return m ? m[1] : null;
}

/** Whether a Nominatim hit is trustworthy enough to place `candidate` there: either it carries the exact house
    number that was asked for, or its own name contains the candidate's (normalized) name - a named park called
    "Donner Park" matching a hit also called "Donner Park", for instance. Anything else - a bare street with no
    number, a town or county center, a differently-named business or road at the same-looking address - is rejected.
    This single rule is what caught every false positive found by hand while this pipeline was built: Waller Mill
    Park's address resolving to a same-named road in an unrelated county, Benton City's resolving to "Smart Storage"
    at that house number, Dubois County Park's resolving to a completely different road name than the one searched. */
function geocodeHitIsTrustworthy(candidate, hit, expectedNumber) {
  if (!hit) return false;
  const name = normalizeName(candidate.name);
  const town = normalizeName(String((candidate && candidate.area) || '').split(',')[0]);
  const display = String(hit.display_name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  // A course literally named after its own town ("Benton City Disc Golf Course" in Benton City) normalizes down to
  // just the town name, which would then "match" almost any address in that town - no real signal at all. Skip the
  // name-match check in that case rather than let it rubber-stamp a wrong result.
  const nameIsJustTheTown = !!name && !!town && name === town;
  if (!nameIsJustTheTown && name && display.includes(name)) return true;
  if (expectedNumber && hit.address && String(hit.address.house_number || '') === String(expectedNumber)) {
    // A house-number match alone is not quite enough: Benton City Disc Golf Course's address resolved to "Smart
    // Storage" at that exact number - a real, differently-named business, not a bare address point. Nominatim tags
    // a result like that with class "shop" or "office"; a plain address point (no named business there at all)
    // carries neither, so this only rejects the specific failure mode actually caught by hand, not ordinary matches.
    return hit.class !== 'shop' && hit.class !== 'office';
  }
  return false;
}

async function nominatimSearch(query, { fetchImpl = fetch, userAgent = NOMINATIM_USER_AGENT } = {}) {
  const url = `${NOMINATIM_URL}?${new URLSearchParams({ q: query, format: 'json', limit: '1', addressdetails: '1' })}`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json' } });
  const text = await res.text();
  try {
    const rows = JSON.parse(text);
    return rows[0] || null;
  } catch {
    return null;   // Nominatim occasionally answers with an XML error page (rate limiting, a transient fault) - treat as no hit, never a crash
  }
}

/** Resolves a real position for one candidate: geocodes its `address` first (when it has one), then falls back to
    its own name and area as a named-place search, trusting a hit only per geocodeHitIsTrustworthy. Returns
    `{ lat, lng }`, both null when nothing trustworthy turns up - never a guessed or "approximate" position, per the
    explicit rule this whole pipeline was built around: a course with no good pin gets no pin, never a misleading
    one. Sleeps `delayMs` (default: just over Nominatim's 1 request/second limit) after every call it makes, so
    callers must geocode candidates one at a time, in sequence, never in parallel. */
async function geocode(candidate, { fetchImpl = fetch, userAgent = NOMINATIM_USER_AGENT, delayMs = 1100, sleepImpl } = {}) {
  const sleep = sleepImpl || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const attempts = [];
  if (candidate.address) attempts.push({ q: `${candidate.address}, ${candidate.area}, USA`, expectedNumber: expectedHouseNumber(candidate.address) });
  attempts.push({ q: `${candidate.name}, ${candidate.area}, USA`, expectedNumber: null });
  for (const { q, expectedNumber } of attempts) {
    const hit = await nominatimSearch(q, { fetchImpl, userAgent });
    await sleep(delayMs);
    if (geocodeHitIsTrustworthy(candidate, hit, expectedNumber)) return { lat: Number(hit.lat), lng: Number(hit.lon) };
  }
  return { lat: null, lng: null };
}

const DEFAULT_ID_PREFIX = 'ai-search-v2';

/** The same `overture_id` slug every batch loaded by hand this session used: the id prefix, a colon, then the
    course's name and area lowercased with everything but letters and digits collapsed to single hyphens. */
function slugify(name, area, idPrefix = DEFAULT_ID_PREFIX) {
  return `${idPrefix}:${(name + ' ' + area).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

/** The single `select public.import_overture_courses(...)` statement for a batch of geocoded candidates (each
    needing at least `name`, `area`, `lat`, `lng`; `holes` defaults to null, same as a hand-built batch leaving an
    unconfirmed hole count out rather than guessing one). Uses a randomized dollar-quote tag per call, the same
    collision-avoidance every hand-written batch this session used, so two calls never clash if concatenated. */
function buildImportStatement(items, { idPrefix = DEFAULT_ID_PREFIX } = {}) {
  const tag = `aidiscovery${Math.random().toString(36).slice(2, 10)}`;
  const rows = items.map((c) => ({
    overture_id: slugify(c.name, c.area, idPrefix),
    name: c.name,
    area: c.area,
    lat: c.lat ?? null,
    lng: c.lng ?? null,
    holes: c.holes ?? null,
  }));
  return `select public.import_overture_courses($${tag}$${JSON.stringify(rows)}$${tag}$::jsonb);`;
}

module.exports = {
  problemWith, looksLikeDuplicate, normalizeName, metersBetween, extractCandidates, reviewCandidates, liveCoursesInState,
  looksOutsideUs, looksUnopened, expectedHouseNumber, geocodeHitIsTrustworthy, geocode, slugify, buildImportStatement,
  BLOCKED_SOURCE_HOSTS, MAX_CANDIDATES,
};
