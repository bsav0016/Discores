// The two calls the nightly course research makes (docs/COURSE_RESEARCH.md): fetch the next batch of courses, and send what
// was found. The database enforces the rules (migrations 0032 and 0033); this checks the same rules first, so a bad finding
// is dropped with a clear message instead of being sent. Fetching is injected so it is tested without a network.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const KINDS = ['website', 'map', 'pars'];
const MAX_ITEMS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HTTPS = /^https:\/\/[^\s]+$/;

const isHttps = (u) => typeof u === 'string' && HTTPS.test(u) && u.length <= 500;

/** The problem with one finding, or null if it passes the database's rules. */
function problemWith(item) {
  if (!item || typeof item !== 'object') return 'not an object';
  if (item.link_problem) return item.link_problem;
  if (typeof item.course_id !== 'string' || !UUID.test(item.course_id)) return 'course_id is not a course id';
  if (!KINDS.includes(item.kind)) return `kind must be one of ${KINDS.join(', ')}`;
  if (!Array.isArray(item.source_urls) || item.source_urls.length < 1 || item.source_urls.length > 5 || !item.source_urls.every(isHttps)) {
    return 'source_urls needs 1 to 5 https links';
  }
  if (item.authoritative !== undefined && typeof item.authoritative !== 'boolean') return 'authoritative must be true or false';
  if (item.note !== undefined && (typeof item.note !== 'string' || item.note.length > 300)) return 'note must be text of at most 300 characters';
  if (item.kind === 'pars') {
    const pars = item.pars;
    if (!Array.isArray(pars) || pars.length < 1 || pars.length > 36 || !pars.every((p) => Number.isInteger(p) && p >= 2 && p <= 6)) {
      return 'pars needs 1 to 36 whole numbers from 2 to 6';
    }
    if (item.url !== undefined && item.url !== null) return 'a pars finding has no url';
  } else {
    if (!isHttps(item.url)) return 'url must be an https link';
    if (item.pars !== undefined && item.pars !== null) return 'a website or map finding has no pars';
  }
  return null;
}

/** Splits findings into the ones to send and the ones dropped (with why). Keeps the first finding for a course and kind. */
function checkFindings(findings) {
  if (!Array.isArray(findings)) throw new Error('The findings must be a list.');
  const send = [];
  const dropped = [];
  const seen = new Set();
  findings.forEach((item, index) => {
    const problem = problemWith(item) || (seen.has(`${item.course_id}:${item.kind}`) ? 'a second finding for the same course and kind' : null);
    if (problem) {
      dropped.push({ index, course_id: item && item.course_id, kind: item && item.kind, problem });
    } else {
      seen.add(`${item.course_id}:${item.kind}`);
      send.push(item);
    }
  });
  return { send, dropped };
}

/**
 * The findings in a model's answer: the last fenced json block if there is one, else the outermost [ ... ]. Throws when there
 * is no list to read. An answer that says "nothing found" as an empty list is fine and gives [].
 */
function extractFindings(text) {
  const answer = String(text || '');
  const fenced = [...answer.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter((b) => b.startsWith('['));
  let candidate = fenced.length ? fenced[fenced.length - 1] : null;
  if (candidate === null) {
    const start = answer.indexOf('[');
    const end = answer.lastIndexOf(']');
    if (start === -1 || end <= start) throw new Error('No list of findings in the answer.');
    candidate = answer.slice(start, end + 1);
  }
  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new Error('The findings in the answer are not valid JSON.');
  }
  if (!Array.isArray(parsed)) throw new Error('The findings must be a list.');
  return parsed;
}

/** The secret key, from the environment or a file only this user can read. Never printed. */
function readKey(env = process.env, home = os.homedir()) {
  const fromEnv = (env.DISCORES_RESEARCH_KEY || '').trim();
  if (fromEnv) return fromEnv;
  const file = path.join(home, '.discores-research-key');
  try {
    const key = fs.readFileSync(file, 'utf8').trim();
    if (key) return key;
  } catch {
    // fall through
  }
  throw new Error('No research key: set DISCORES_RESEARCH_KEY (or put it in ~/.discores-research-key).');
}

/** The public project address and anon key: from the environment, or the same values the app ships with (app/eas.json). */
function publicSettings(env = process.env, easPath = path.join(__dirname, '..', 'eas.json')) {
  let shipped = {};
  try {
    shipped = JSON.parse(fs.readFileSync(easPath, 'utf8')).build.production.env;
  } catch {
    // optional when the environment provides both
  }
  const url = env.SUPABASE_URL || shipped.EXPO_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || shipped.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('No Supabase URL and anon key: set SUPABASE_URL and SUPABASE_ANON_KEY.');
  return { url: url.replace(/\/$/, ''), key };
}

async function rpc({ settings, name, args, fetchImpl = fetch }) {
  const res = await fetchImpl(`${settings.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: settings.key, Authorization: `Bearer ${settings.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    // The body is the server's short refusal ("not allowed", "function not found"), never the key.
    throw new Error(`${name}: HTTP ${res.status} ${String(await res.text()).slice(0, 200)}`);
  }
  return res.json();
}

/** The next batch of courses to research (they are marked as handed out, so none comes twice). */
function nextCourses({ settings, key, n = 10, fetchImpl }) {
  return rpc({ settings, name: 'next_courses_to_research', args: { p_key: key, p_n: n }, fetchImpl });
}

/** Sends the findings that pass the local check; returns what the database said and what was dropped. */
async function submitFindings({ settings, key, findings, fetchImpl }) {
  const { send, dropped } = checkFindings(findings);
  const results = send.length ? await rpc({ settings, name: 'submit_course_research', args: { p_key: key, p_items: send }, fetchImpl }) : [];
  return { sent: send.length, dropped, results };
}

const HTTP = /^http:\/\/[^\s]+$/;

/** True when the https address answers (any answer but a server error or a failed connection counts: some sites turn bots away with a 403). */
async function httpsWorks(url, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  try {
    const res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    return res.status < 400 || [401, 403, 405, 429].includes(res.status);
  } catch {
    return false;
  }
}

/**
 * Many small town and tourism sites are still written as http:// by search results. Upgrades a finding's link to https when the
 * https address answers (otherwise it is left as it is, and then dropped by problemWith), and rewrites source_urls, which are
 * only a record of the pages read, to https.
 */
async function upgradeLinks(findings, options) {
  if (!Array.isArray(findings)) return findings;
  return Promise.all(findings.map(async (item) => {
    if (!item || typeof item !== 'object') return item;
    const out = { ...item };
    if (Array.isArray(out.source_urls)) out.source_urls = out.source_urls.map((u) => (typeof u === 'string' && HTTP.test(u) ? `https://${u.slice(7)}` : u));
    if (typeof out.url === 'string' && HTTP.test(out.url)) {
      const upgraded = `https://${out.url.slice(7)}`;
      if (await httpsWorks(upgraded, options)) out.url = upgraded;
    }
    return out;
  }));
}

/** Why a website or map link is no good (a 404, a server error, no answer), or null when it answers. A 403 or 429 is fine: bot checks turn scripts away, not people. */
async function linkProblem(url, { fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  try {
    const res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    if (res.status < 400 || [401, 403, 405, 429].includes(res.status)) return null;
    return `the link does not load (HTTP ${res.status})`;
  } catch {
    return 'the link does not load (no answer)';
  }
}

/** Marks website and map findings whose link does not load, so problemWith drops them with the reason. */
async function verifyLinks(findings, options) {
  if (!Array.isArray(findings)) return findings;
  return Promise.all(findings.map(async (item) => {
    if (!item || typeof item !== 'object' || !['website', 'map'].includes(item.kind) || !isHttps(item.url)) return item;
    const problem = await linkProblem(item.url, options);
    return problem ? { ...item, link_problem: problem } : item;
  }));
}

module.exports = { verifyLinks, linkProblem, upgradeLinks, httpsWorks, KINDS, MAX_ITEMS, problemWith, checkFindings, extractFindings, readKey, publicSettings, nextCourses, submitFindings };
