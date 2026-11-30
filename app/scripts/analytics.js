// Adds the Umami visitor counter to every page of the built website. Run by the "Publish site" workflow after the pages are
// built, so nothing is committed: with no UMAMI_SITE_ID set (the default) the pages are published exactly as they are.
//
//   node app/scripts/analytics.js [siteDir]
//
// Environment: UMAMI_SITE_ID (a UUID from the Umami dashboard, public by design), UMAMI_SRC (default Umami cloud's
// script), SITE_URL (its host becomes data-domains, so a preview or localhost copy is never counted).
//
// Umami sets no cookies and keeps no personal data or IP address, and the script obeys the browser's Do Not Track
// setting. It is for the website only; the app has no analytics.
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SRC = 'https://cloud.umami.is/script.js';
const DEFAULT_SITE_URL = 'https://bsav0016.github.io/Discores/';
const SITE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MARKER = 'data-website-id=';

/** The script tag for a site, or null when no valid site id is given. */
function scriptTag({ siteId, src = DEFAULT_SRC, siteUrl = DEFAULT_SITE_URL }) {
  if (!siteId) return null;
  if (!SITE_ID.test(siteId)) throw new Error('UMAMI_SITE_ID is not a site id (expected a UUID from the Umami dashboard).');
  const source = new URL(src);
  if (source.protocol !== 'https:') throw new Error('UMAMI_SRC must be an https address.');
  const host = new URL(siteUrl).hostname;
  return `<script defer src="${source.href}" data-website-id="${siteId}" data-domains="${host}" data-do-not-track="true"></script>`;
}

/** The page with the script tag added at the end of its head. Pages that already have it, or have no head, are unchanged. */
function addAnalytics(html, options) {
  const tag = scriptTag(options);
  if (!tag || html.includes(MARKER) || !html.includes('</head>')) return html;
  return html.replace('</head>', `${tag}\n</head>`);
}

function htmlFiles(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...htmlFiles(full));
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found;
}

/** Adds the counter to every page under dir; returns how many pages changed. The Google verification file is left alone. */
function applyToDir(dir, options) {
  let changed = 0;
  for (const file of htmlFiles(dir)) {
    if (path.basename(file).startsWith('google')) continue;
    const before = fs.readFileSync(file, 'utf8');
    const after = addAnalytics(before, options);
    if (after !== before) {
      fs.writeFileSync(file, after);
      changed += 1;
    }
  }
  return changed;
}

function main() {
  const dir = path.resolve(process.argv[2] || 'site');
  const siteId = (process.env.UMAMI_SITE_ID || '').trim();
  if (!siteId) {
    console.log('UMAMI_SITE_ID is not set: no visitor counter added.');
    return;
  }
  const changed = applyToDir(dir, {
    siteId,
    src: (process.env.UMAMI_SRC || '').trim() || DEFAULT_SRC,
    siteUrl: (process.env.SITE_URL || '').trim() || DEFAULT_SITE_URL,
  });
  if (changed === 0) throw new Error(`No pages were changed in ${dir}; is the site built?`);
  console.log(`Visitor counter added to ${changed} pages.`);
}

if (require.main === module) main();

module.exports = { scriptTag, addAnalytics, applyToDir };
