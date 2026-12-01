// Adds the website traffic section to the weekly report. Run by the Growth report workflow.
//
//   GOATCOUNTER_API_TOKEN=... node app/scripts/traffic-digest.js report.md
//
// Reads page views from GoatCounter's API (read-only key, created in the dashboard under [your name] > API) and appends a
// section to the file, creating it if the growth numbers were not fetched. The token is only ever sent to GoatCounter and is
// never printed. If anything fails, the section says so and the command still succeeds, so the rest of the report is posted.
const fs = require('node:fs');
const { collect, formatDigest } = require('./trafficDigest');

const DEFAULT_CODE = 'bsav0016';
const GAP_MS = 300; // the API allows 4 requests a second

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeClient({ code, token, fetchImpl = fetch, gap = GAP_MS }) {
  const base = `https://${code}.goatcounter.com/api/v0`;
  async function get(path, params) {
    const url = `${base}${path}?${new URLSearchParams(params)}`;
    for (let attempt = 0; attempt < 3; attempt++) {
      await sleep(gap);
      const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
      if (res.status === 429) {
        // Over the rate limit: wait for the reset the API reports (at most 5 s) and try again.
        await sleep(Math.min(5, Number(res.headers.get('X-Rate-Limit-Reset')) || 1) * 1000);
        continue;
      }
      if (!res.ok) {
        // GoatCounter explains refusals in a short error field; never the key.
        const body = await res.json().catch(() => ({}));
        throw new Error(`GoatCounter answered HTTP ${res.status} for ${path}${body.error ? `: ${String(body.error).slice(0, 120)}` : ''}`);
      }
      return res.json();
    }
    throw new Error('GoatCounter kept answering HTTP 429 (rate limit)');
  }
  return {
    hits: (params) => get('/stats/hits', params),
    refs: (pathId, params) => get(`/stats/hits/${pathId}`, params),
  };
}

/** The section to append: the numbers, or a short note saying why there are none. */
async function buildSection({ token, code = DEFAULT_CODE, now = new Date(), fetchImpl, gap } = {}) {
  try {
    if (!token) throw new Error('GOATCOUNTER_API_TOKEN is not set');
    const data = await collect(makeClient({ code, token, fetchImpl, gap }), { now });
    return formatDigest(data);
  } catch (e) {
    return `### Website page views\n\nNot available this week: ${String(e.message).replace(token || '\u0000', '[token]')}. See docs/GROWTH_REPORT.md.`;
  }
}

async function main() {
  const out = process.argv[2] || 'report.md';
  const section = await buildSection({
    token: (process.env.GOATCOUNTER_API_TOKEN || '').trim(),
    code: (process.env.GOATCOUNTER_CODE || '').trim() || DEFAULT_CODE,
  });
  const existing = fs.existsSync(out) ? `${fs.readFileSync(out, 'utf8').trimEnd()}\n\n` : `## Week ending ${new Date().toISOString().slice(0, 10)}\n\n`;
  fs.writeFileSync(out, `${existing}${section}\n`);
  console.log(`Appended the website traffic section to ${out}`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { makeClient, buildSection };
