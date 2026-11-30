// Adds the GoatCounter visitor counter to every page of the built website. Run by the "Publish site" workflow after the
// pages are built, so nothing is committed. It is on by default (all the GitHub Pages sites share the one GoatCounter
// site below); setting the repository variable GOATCOUNTER_CODE to "off" publishes the pages without it.
//
//   node app/scripts/analytics.js [siteDir]
//
// Environment: GOATCOUNTER_CODE, optional: another site code (the part before .goatcounter.com in the dashboard address;
// public by design), or off / none / false / 0 / no to leave the counter out.
//
// GoatCounter sets no cookies and does not store the visitor's IP address. Its script ignores visits from local addresses
// (localhost, a file, a private network). It is for the website only; the app has no analytics.
const fs = require('node:fs');
const path = require('node:path');

const SCRIPT_SRC = '//gc.zgo.at/count.js';
const DEFAULT_CODE = 'bsav0016';
const OFF = new Set(['off', 'none', 'false', '0', 'no']);
const CODE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const MARKER = 'data-goatcounter=';

/** The script tag for a site code, or null when no code is given. */
function scriptTag({ code }) {
  if (!code) return null;
  if (!CODE.test(code)) throw new Error('GOATCOUNTER_CODE is not a site code (lowercase letters, digits and hyphens, from the GoatCounter address).');
  return `<script data-goatcounter="https://${code}.goatcounter.com/count" async src="${SCRIPT_SRC}"></script>`;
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

/** The site code to use, or null when the counter is switched off. An empty or missing value means the default site. */
function resolveCode(value) {
  const configured = (value || '').trim();
  if (OFF.has(configured.toLowerCase())) return null;
  return configured || DEFAULT_CODE;
}

function main() {
  const dir = path.resolve(process.argv[2] || 'site');
  const code = resolveCode(process.env.GOATCOUNTER_CODE);
  if (!code) {
    console.log('GOATCOUNTER_CODE is off: no visitor counter added.');
    return;
  }
  const changed = applyToDir(dir, { code });
  if (changed === 0) throw new Error(`No pages were changed in ${dir}; is the site built?`);
  console.log(`Visitor counter added to ${changed} pages.`);
}

if (require.main === module) main();

module.exports = { scriptTag, addAnalytics, applyToDir, resolveCode, DEFAULT_CODE };
