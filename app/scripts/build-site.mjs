// Builds the public web pages into site/ (plain HTML, no dependencies): the home page, the legal pages (from
// docs/legal), and the FAQ, support and press pages (from docs/site). The course pages are built separately by
// build-courses.js. App stores ask for public URLs for the privacy policy, support and deleting an account: upload
// site/ to any static host (GitHub Pages, Netlify, Cloudflare Pages, ...). Run: node app/scripts/build-site.mjs
//
// SITE_URL (default the GitHub Pages address) sets the canonical and preview-image addresses. The Publish site
// workflow builds with the repository variable of the same name, so a custom domain needs no code change.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import growthLinks from './growthLinks.js';
import chrome from './siteChrome.js';
import courseSite from './courseSite.js';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const SITE = (process.env.SITE_URL || 'https://bsav0016.github.io/Discores/').replace(/\/?$/, '/');
const APP_STORE = 'https://apps.apple.com/us/app/discores-disc-golf-scorecard/id6820334635';
const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.discores.app';
const APP_STORE_ID = '6820334635';

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (t) =>
  esc(t)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');

function toHtml(md) {
  const out = [];
  let list = false;
  const closeList = () => list && (out.push('</ul>'), (list = false));
  for (const raw of md.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const t = raw.trim();
    if (!t) { closeList(); continue; }
    if (t.startsWith('- ')) { if (!list) out.push('<ul>'); list = true; out.push(`<li>${inline(t.slice(2))}</li>`); continue; }
    closeList();
    const num = t.match(/^\d+\.\s+(.*)/);
    if (num) { out.push(`<p class="step">${inline(t)}</p>`); continue; }
    if (t.startsWith('## ')) out.push(`<h2>${inline(t.slice(3))}</h2>`);
    else if (t.startsWith('# ')) out.push(`<h1>${inline(t.slice(2))}</h1>`);
    else out.push(`<p>${inline(t)}</p>`);
  }
  closeList();
  return out.join('\n');
}

const DEFAULT_DESCRIPTION =
  'Discores is a free disc golf scorecard that works with no signal. Keep score, play with friends and see your stats. No ads, no tracking.';

const HOME_CSS = `
  .hero { display:grid; grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr); gap:24px 40px; align-items:center; background:var(--hero); border-radius:24px; padding:36px 40px; margin:8px 0 28px; overflow:hidden; }
  .hero h1 { font-size:clamp(32px,5.2vw,52px); line-height:1.08; letter-spacing:-1px; margin:0 0 12px; }
  .hero .lead { font-size:18px; color:var(--muted); margin:0 0 20px; max-width:34em; }
  .finder { display:flex; flex-wrap:wrap; gap:10px; margin:0 0 10px; }
  .finder input { flex:1 1 240px; min-width:0; padding:13px 16px; border:2px solid var(--line); border-radius:12px; background:var(--card); color:var(--ink); font:inherit; }
  .finder .btn { flex:0 0 auto; }
  .hero .sub { display:flex; flex-wrap:wrap; gap:6px 18px; font-size:15px; margin:0; }
  .hero .phone { justify-self:center; }
  .hero .phone img { display:block; width:min(240px,100%); height:auto; border-radius:26px; border:1px solid var(--line); box-shadow:0 18px 40px rgba(20,32,26,.18); transform:rotate(2deg); }
  .numbers { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin:0 0 36px; padding:0; list-style:none; }
  .numbers li { border-left:4px solid var(--accent); padding:2px 0 2px 14px; }
  .numbers b { display:block; font-size:30px; line-height:1.1; letter-spacing:-.5px; font-variant-numeric:tabular-nums; } .numbers span { color:var(--muted); font-size:14px; }
  section.block { margin:0 0 44px; } section.block > h2 { font-size:26px; letter-spacing:-.4px; margin:0 0 6px; } section.block > p.intro { color:var(--muted); margin:0 0 16px; max-width:40em; }
  .states { display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:8px; margin:0 0 14px; padding:0; list-style:none; }
  .states a { display:flex; justify-content:space-between; gap:8px; padding:9px 12px; background:var(--card); border:1px solid var(--line); border-radius:10px; text-decoration:none; color:var(--ink); font-weight:600; }
  .states a:hover { border-color:var(--brand); } .states small { color:var(--muted); font-weight:400; font-variant-numeric:tabular-nums; }
  .states.big { grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); }
  h3.group { font-size:15px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); margin:18px 0 8px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:14px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:16px 18px; }
  .card h3 { margin:0 0 4px; font-size:18px; } .card p { margin:0 0 8px; color:var(--muted); } .card a.more { font-weight:600; }
  .app { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:24px 40px; align-items:center; background:var(--card); border:1px solid var(--line); border-radius:24px; padding:32px 36px; }
  .app h2 { font-size:28px; letter-spacing:-.5px; margin:0 0 8px; } .app ul { padding-left:20px; margin:0 0 20px; } .app li { margin:4px 0; }
  .app .buttons { display:flex; flex-wrap:wrap; gap:12px; }
  .qr { display:flex; align-items:center; gap:14px; margin:18px 0 0; color:var(--muted); font-size:14px; max-width:26em; } .qr img { border-radius:10px; border:1px solid var(--line); background:#fff; flex:none; }
  @media (max-width:760px), (hover:none) { .qr { display:none; } }
  .shots { display:flex; gap:12px; justify-content:center; } .shots img { width:min(190px,44%); height:auto; border-radius:18px; border:1px solid var(--line); display:block; }
  .shots img + img { margin-top:28px; }
  @media (max-width:760px) { .hero, .app { grid-template-columns:1fr; padding:24px 18px; border-radius:18px; } .hero .phone { display:none; } }
`;

// Every page's store buttons carry a campaign named after the page (web-home, web-faq, ...), so installs that came from
// the site can be told apart in the store consoles. See docs/GROWTH_LINKS.md.
function page(options) {
  const campaign = `web-${options.file.replace(/\.html$/, '')}`;
  return pageHtml(options)
    .split(`"${APP_STORE}"`).join(`"${growthLinks.tagStoreLink(APP_STORE, campaign).replace(/&/g, '&amp;')}"`)
    .split(`"${PLAY_STORE}"`).join(`"${growthLinks.tagStoreLink(PLAY_STORE, campaign).replace(/&/g, '&amp;')}"`);
}

function pageHtml({ file, title, body, description = DEFAULT_DESCRIPTION, wide = false, jsonLd = null, fullTitle = null, css = '', script = '', head = '' }) {
  const heading = fullTitle || `${title} | Discores`;
  const url = `${SITE}${file === 'index.html' ? '' : file}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(heading)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="img/icon.png">
<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Discores">
<meta property="og:title" content="${esc(heading)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(`${SITE}img/og.png`)}">
<meta name="twitter:card" content="summary_large_image">
${head ? `${head}\n` : ''}${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}<style>${chrome.CSS}${css}</style>
</head>
<body>
<main${wide ? ' class="wide"' : ''}>
${chrome.header('')}
${wide ? body : `<article>\n${body}\n</article>`}
${chrome.footer('')}
</main>${script}
</body>
</html>
`;
}

mkdirSync(root('site'), { recursive: true });

const docs = [
  ['privacy.html', 'Privacy Policy', 'legal/privacy-policy.md', 'How Discores handles your data: what we collect, who can see it, and how to delete it.'],
  ['terms.html', 'Terms of Service', 'legal/terms-of-service.md', 'The terms for using Discores.'],
  ['delete-account.html', 'Delete your account', 'legal/delete-account.md', 'How to delete your Discores account and data.'],
  ['faq.html', 'FAQ', 'site/faq.md', 'Answers about Discores: it is free, works offline, and how friends, courses and your data work.'],
  ['support.html', 'Support', 'site/support.md', 'Get help with Discores, or tell us about a bug or an idea.'],
  ['press.html', 'Press kit', 'site/press.md', 'Facts, images and contact for anyone writing about Discores.'],
];
for (const [file, title, src, description] of docs) {
  writeFileSync(root(`site/${file}`), page({ file, title, description, body: toHtml(readFileSync(root(`docs/${src}`), 'utf8')) }));
}

// The District of Columbia has no courses listed, so it has no page to link to.
const stateLinks = Object.entries(courseSite.US_STATES).filter(([code]) => code !== 'DC')
  .map(([, name]) => `<li><a href="courses/${courseSite.slug(name)}.html"><span>${esc(name)}</span><small data-place="${courseSite.slug(name)}"></small></a></li>`).join('\n');
const countryNames = ['Canada', 'Australia', 'Finland', 'Sweden', 'Norway', 'Denmark', 'Estonia', 'Czechia', 'United Kingdom', 'Germany', 'New Zealand', 'Japan'];
// Canada and Australia are listed by province and state, so their tiles open that section of the all-places page.
const placeHref = (name) => (name === 'Canada' || name === 'Australia' ? `courses/index.html#${courseSite.slug(name)}` : `courses/${courseSite.slug(name)}.html`);
const countryLinks = countryNames
  .map((name) => `<li><a href="${placeHref(name)}"><span>${esc(name)}</span><small data-place="${courseSite.slug(name)}"></small></a></li>`).join('\n');

const home = `<section class="hero">
<div>
<h1>Find a disc golf course near you</h1>
<p class="lead">Search any city, address or zip code to see the courses around it, with websites, course maps and par lists where we have them. Free, no account.</p>
<form class="finder" action="courses/map.html" method="get" role="search">
<input type="search" name="q" id="home-q" placeholder="City, address or zip code" aria-label="Search a place" autocomplete="off">
<button class="btn" type="submit">Find courses</button>
</form>
<p class="sub"><a href="courses/map.html?near=1">Use my location</a><a href="courses/map.html?show=website">Courses with a website</a><a href="courses/map.html?show=map">With a course map</a><a href="courses/map.html">Open the full map</a></p>
</div>
<div class="phone"><img src="img/courses.png" alt="The Discores app searching for a course by name" width="240" height="533"></div>
</section>
<ul class="numbers" aria-label="What is in the course list">
<li><b data-stat="courses">5,000+</b><span>courses listed</span></li>
<li><b data-stat="countries">30+</b><span>countries and regions</span></li>
<li><b data-stat="website">800+</b><span>with a website</span></li>
<li><b data-stat="map">150+</b><span>with a course map</span></li>
<li><b data-stat="pars">150+</b><span>with a par list</span></li>
</ul>
<section class="block" id="states">
<h2>Browse courses by place</h2>
<p class="intro">Every state and country page lists its courses by city, with links to the course website, the course map and directions.</p>
<h3 class="group">United States</h3>
<ul class="states">
${stateLinks}
</ul>
<h3 class="group">Canada, Australia and beyond</h3>
<ul class="states big">
${countryLinks}
</ul>
<p><a class="btn soft" href="courses/index.html">All places</a></p>
</section>
<section class="block">
<h2>What we know about each course</h2>
<p class="intro">The list comes from OpenStreetMap, Overture Maps and players who add their own course. A nightly search adds more. Websites, maps and pars are found automatically and are not checked by hand, so each one links to where it came from.</p>
<div class="grid">
<div class="card"><h3>Where it is</h3><p>A map position for most courses, with Google Maps and Apple Maps links for directions.</p><a class="more" href="courses/map.html">See the map</a></div>
<div class="card"><h3>Websites and course maps</h3><p>The course's own page, its park or club, and downloadable layouts, for hundreds of courses and more every night.</p><a class="more" href="courses/map.html?show=website">Courses with a website</a></div>
<div class="card"><h3>Pars</h3><p>Hole-by-hole pars where they are listed online. Players confirm them in the app, and confirmed pars get their own page.</p><a class="more" href="courses/map.html?show=pars">Courses with pars</a></div>
<div class="card"><h3>Missing a course?</h3><p>Add it in the app: drop a pin on the first hole and choose whether it is shown to everyone.</p><a class="more" href="#app">Get the app</a></div>
</div>
</section>
<section class="app" id="app">
<div>
<h2>Keep score at the course</h2>
<ul>
<li>Works with no signal: scores are saved on your phone and sync later.</li>
<li>Play with friends: each player confirms their own scores.</li>
<li>Your best round at every course, and how you play each hole.</li>
<li>Free, no ads, no tracking. Score as a guest with no account.</li>
</ul>
<div class="buttons"><a class="btn" href="${APP_STORE}">Get it on the App Store</a><a class="btn" href="${PLAY_STORE}">Get it on Google Play</a></div>
<p class="qr"><img src="img/get-qr.svg" alt="QR code that opens the Discores download page on a phone" width="104" height="104" loading="lazy"><span><strong>On a computer?</strong> Point your phone's camera at this code to get the app for your phone.</span></p>
</div>
<div class="shots"><img src="img/scoring.png" alt="Scoring a round: tap to set each player's strokes on the hole" width="190" height="422" loading="lazy"><img src="img/stats.png" alt="Stats: birdies, pars and bogeys, and the average on every hole" width="190" height="422" loading="lazy"></div>
</section>`;

// Fills in the live numbers when courses/stats.json (written with the course pages) loads; the page reads fine without it.
const homeScript = `
<script>
fetch('courses/stats.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (s) {
  if (!s) return;
  document.querySelectorAll('[data-stat]').forEach(function (e) {
    var v = s[e.getAttribute('data-stat')];
    if (typeof v === 'number') e.textContent = v.toLocaleString('en-US');
  });
  document.querySelectorAll('[data-place]').forEach(function (e) {
    var n = s.places && s.places[e.getAttribute('data-place')];
    if (n) e.textContent = n;
  });
}).catch(function () {});
</script>`;

const homeDescription = 'Find disc golf courses near you: search by city or zip, browse by state and country, and see websites, course maps and pars. Then keep score with the free Discores app.';
writeFileSync(root('site/index.html'), page({
  file: 'index.html', title: 'Discores', fullTitle: 'Discores: find disc golf courses near you, then keep score', description: homeDescription,
  body: home, wide: true, css: HOME_CSS, script: homeScript,
  jsonLd: [
    {
      '@context': 'https://schema.org', '@type': 'MobileApplication', name: 'Discores',
      description: DEFAULT_DESCRIPTION, applicationCategory: 'SportsApplication', operatingSystem: 'iOS, Android',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, url: SITE,
      author: { '@type': 'Organization', name: 'Savidge Apps' },
    },
    {
      '@context': 'https://schema.org', '@type': 'WebSite', name: 'Discores', url: SITE,
      potentialAction: { '@type': 'SearchAction', target: `${SITE}courses/map.html?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
    },
  ],
}));
console.log('site/ written:', ['index.html', ...docs.map((d) => d[0])].join(', '));

// /get.html: one address for flyers, bios and the QR code. A phone goes straight to its own store; anything else sees both buttons.
// The buttons carry the web-get campaign, and the script reads the store addresses from them, so the tagging stays in one place.
const getBody = `<h1>Get Discores</h1>
<p>A free disc golf scorecard that works with no signal. No ads, no tracking.</p>
<p class="buttons"><a class="btn" id="get-ios" href="${APP_STORE}">Get it on the App Store</a> <a class="btn" id="get-android" href="${PLAY_STORE}">Get it on Google Play</a></p>
<p id="get-note"></p>
<p><a href="index.html">See what Discores does</a> or <a href="courses/index.html">find a course</a>.</p>`;
const getScript = `
<script>
(function () {
  var ua = navigator.userAgent || '', ios = /iPhone|iPad|iPod/i.test(ua), android = /Android/i.test(ua);
  var go = document.getElementById(ios ? 'get-ios' : android ? 'get-android' : '');
  if (!go) return;
  document.getElementById('get-note').textContent = 'Taking you to the store. If nothing happens, use the button above.';
  setTimeout(function () { location.replace(go.href); }, 400);
})();
</script>`;
writeFileSync(root('site/get.html'), page({
  file: 'get.html', title: 'Get the app', description: 'Download Discores, the free disc golf scorecard, for iPhone or Android.',
  body: getBody, script: getScript, head: '<meta name="robots" content="noindex">',
}));
console.log('site/get.html written');
