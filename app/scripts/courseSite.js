// Builds the public "disc golf courses" pages from the course list. Pure functions (no network, no files) so every
// case is tested; build-courses.js fetches the data and writes the files.
//
// What it makes, and why it is not one page per course:
//  - A page per region (a US state, a country, a Canadian province, an Australian state) listing its courses by city.
//  - A page per course only once its pars have been confirmed by players (layout.verified). Until then a course
//    page would be a name and a placeholder hole count: thin, near-duplicate pages that search engines ignore, and
//    pars that are not real. As players confirm pars in the app, those courses get their page on the next build.
//  - sitemap.xml and robots.txt.

const { tagStoreLink } = require('./growthLinks');

const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};
const CA_PROVINCES = {
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan',
};
const AU_STATES = {
  NSW: 'New South Wales', QLD: 'Queensland', VIC: 'Victoria', WA: 'Western Australia', SA: 'South Australia',
  TAS: 'Tasmania', ACT: 'Australian Capital Territory', NT: 'Northern Territory',
};
const COUNTRIES = {
  FI: 'Finland', SE: 'Sweden', NO: 'Norway', DK: 'Denmark', EE: 'Estonia', CZ: 'Czechia', GB: 'United Kingdom',
  LV: 'Latvia', NZ: 'New Zealand', HR: 'Croatia', ES: 'Spain', DE: 'Germany', NL: 'Netherlands', IN: 'India',
  FR: 'France', IT: 'Italy', PL: 'Poland', LT: 'Lithuania', AT: 'Austria', CH: 'Switzerland', BE: 'Belgium',
  IE: 'Ireland', PT: 'Portugal', JP: 'Japan', AU: 'Australia', MX: 'Mexico', BR: 'Brazil', ZA: 'South Africa',
  HU: 'Hungary', SK: 'Slovakia', SI: 'Slovenia', RO: 'Romania', BG: 'Bulgaria', GR: 'Greece', IS: 'Iceland',
};

const chrome = require('./siteChrome');

const APP_STORE_ID = '6820334635';
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Lowercase ASCII with dashes, safe in a file name and a URL. */
function slug(text) {
  const letters = { ø: 'o', Ø: 'O', æ: 'ae', Æ: 'AE', ß: 'ss', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L', þ: 'th', ð: 'd' };
  const s = String(text ?? '')
    .replace(/[øØæÆßđĐłŁþð]/g, (ch) => letters[ch])
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'x';
}

/** "City, ST" -> { city, code }. An area with no comma is only a code (or only a city). */
function splitArea(area) {
  const a = String(area ?? '').trim();
  const m = a.match(/^(.*),\s*([^,]+)$/);
  if (m) return { city: m[1].trim(), code: m[2].trim().toUpperCase() };
  return /^[A-Za-z]{2,3}$/.test(a) ? { city: '', code: a.toUpperCase() } : { city: a, code: '' };
}

/**
 * The region a course belongs to. Two-letter codes are shared between US states and countries (DE is Delaware and
 * Germany, CA is California and Canada, IN is Indiana and India), so the course's rounded position settles those:
 * west of the prime meridian it is the American state, east of it the country.
 */
function regionFor(area, location) {
  const { city, code } = splitArea(area);
  const lon = location && Number.isFinite(location.lon) ? location.lon : null;
  const lat = location && Number.isFinite(location.lat) ? location.lat : null;
  const make = (name, kind) => ({ city, name, kind, slug: slug(name) });

  if (code === 'DE') return lon !== null && lon > 0 ? make('Germany', 'country') : make('Delaware', 'US state');
  if (code === 'IN') return lon !== null && lon > 0 ? make('India', 'country') : make('Indiana', 'US state');
  if (code === 'NL') return lon !== null && lon > 0 ? make('Netherlands', 'country') : make(CA_PROVINCES.NL, 'province');
  if (code === 'CA') {
    // Canada's own provinces use their own codes, so a plain CA is California unless it is clearly north of the border.
    return lat !== null && lat > 49.2 ? make('Canada', 'country') : make('California', 'US state');
  }
  if (code === 'SK' && lon !== null && lon > 0) return make('Slovakia', 'country');
  if (code === 'WA' && lon !== null && lon > 100) return make(AU_STATES.WA, 'state');
  if (US_STATES[code]) return make(US_STATES[code], 'US state');
  if (CA_PROVINCES[code]) return make(CA_PROVINCES[code], 'province');
  if (AU_STATES[code]) return make(AU_STATES[code], 'state');
  if (COUNTRIES[code]) return make(COUNTRIES[code], 'country');
  return make('Other places', 'other');
}

const SAFE_URL = /^https:\/\/[^\s"'<>]+$/;
const safeUrl = (u) => (typeof u === 'string' && SAFE_URL.test(u) ? u : null);
const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/**
 * The par list a course page shows: pars players confirmed in the app come first; otherwise pars the research routine
 * found (and the database accepted), with the pages they came from. null when there is neither.
 */
function pagePars(course) {
  if (course.verifiedPars) return { pars: course.verifiedPars, confirmed: true, sources: [] };
  const found = course.research && course.research.pars;
  if (found && Array.isArray(found.pars) && found.pars.length) {
    const sources = [...new Set((found.sources || []).map(safeUrl).filter(Boolean))];
    if (sources.length) return { pars: found.pars, confirmed: false, sources };
  }
  return null;
}

/** A course gets its own page once there is something to show: pars (confirmed or listed), a website or a course map. */
function hasPage(course) {
  const r = course.research || {};
  return !!(pagePars(course) || safeUrl(r.website && r.website.url) || safeUrl(r.map && r.map.url));
}

/** Groups courses by region, then by city, each list sorted. Duplicate name+area rows are dropped. */
function groupCourses(courses) {
  const seen = new Set();
  const regions = new Map();
  for (const c of courses) {
    const name = String(c.name ?? '').trim();
    if (!name) continue;
    const key = `${name.toLowerCase()}|${String(c.area ?? '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = regionFor(c.area, c.location);
    if (!regions.has(r.slug)) regions.set(r.slug, { name: r.name, kind: r.kind, slug: r.slug, cities: new Map(), count: 0 });
    const region = regions.get(r.slug);
    const city = r.city || 'Other';
    if (!region.cities.has(city)) region.cities.set(city, []);
    region.cities.get(city).push({ ...c, name, pageSlug: hasPage(c) ? `${slug(name)}-${String(c.id).slice(0, 8)}` : null });
    region.count++;
  }
  for (const region of regions.values()) {
    region.cities = new Map([...region.cities.entries()].sort((a, b) => a[0].localeCompare(b[0])));
    for (const list of region.cities.values()) list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return [...regions.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const CREDIT =
  'Some course data © OpenStreetMap contributors (ODbL), Overture Maps Foundation (CDLA Permissive 2.0) and ' +
  'Foursquare Labs, Inc. (Apache 2.0). Copyright 2024 Foursquare Labs, Inc. All rights reserved.';

function shell({ title, description, canonical, body, depth, jsonLd, head = '', wide = false, extraCss = '', appArgument = '' }) {
  const up = '../'.repeat(depth);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}${appArgument ? `, app-argument=${esc(appArgument)}` : ''}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}<link rel="icon" href="${up}img/icon.png">
<style>${chrome.CSS}
  ul { margin:4px 0; }
  .getbtns { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
  .cta { background:var(--bg); border:1px solid var(--line); border-radius:12px; padding:12px 16px; margin:16px 0; }
  table { border-collapse:collapse; } th, td { border:1px solid var(--line); padding:4px 6px; text-align:center; font-size:14px; font-variant-numeric:tabular-nums; }
  .maps { font-size:14px; color:var(--muted); margin-left:6px; white-space:nowrap; }
  .jump a { margin-right:14px; white-space:nowrap; line-height:1.9; }
  .filters { position:sticky; top:0; z-index:2; background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px 14px; margin:16px 0; display:flex; flex-wrap:wrap; gap:8px 16px; align-items:center; }
  .filters input[type=search] { flex:1 1 240px; min-width:0; padding:10px 12px; border:1.5px solid var(--line); border-radius:10px; background:var(--bg); color:var(--ink); font:inherit; }
  .filters .checks { color:var(--muted); font-size:14px; } .filters .checks label { margin-right:10px; white-space:nowrap; } .filters p { flex:1 0 100%; margin:0; font-size:14px; color:var(--muted); }${wide ? '\n  main { max-width:1040px; }' : ''}${extraCss}
</style>
${head ? `${head}\n` : ''}</head>
<body>
<main>
${chrome.header(up)}
<article>
${body}
</article>
${chrome.footer(up, esc(CREDIT))}
</main>
</body>
</html>
`;
}

function cta(config, courseName = '') {
  const links = [];
  // One campaign for every course page: a page per region would be hundreds of campaigns, and the console only needs to
  // know that the installs came from the course pages.
  if (config.appStoreUrl) links.push(`<a class="btn small" href="${esc(tagStoreLink(config.appStoreUrl, 'web-courses'))}">App Store</a>`);
  if (config.playStoreUrl) links.push(`<a class="btn small" href="${esc(tagStoreLink(config.playStoreUrl, 'web-courses'))}">Google Play</a>`);
  const where = links.length ? `<div class="getbtns">${links.join(' ')}</div>` : '';
  return `<div class="cta"><strong>${courseName ? `Playing ${esc(courseName)}? Keep` : 'Keep'} score with Discores.</strong> Free, no ads, works offline, and friends can score the round together.${where}</div>`;
}

const { mapRows, mapPage } = require('./courseMap');
const { pinPage } = require('./coursePin');
const { approvePage } = require('./courseApprove');

const COUNTRY_CODE = { 'US state': 'US', province: 'CA', state: 'AU' };

/**
 * Map-search links for a course: Google Maps and Apple Maps, searching for its name and town. Searching by name lands on the
 * real place; the course's own coordinates are only stored rounded to about 1 km and are not used here.
 */
function mapLinks(course, region) {
  // "disc golf" helps a map search when the name does not already say what it is.
  const says = /\b(disc|disk|frisbee)\s*golf\b|\bdgc\b|\bfrolf\b/i.test(course.name);
  const query = `${course.name}${says ? '' : ' disc golf'} ${course.area || region.name}`;
  const q = encodeURIComponent(query);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: `https://maps.apple.com/?q=${q}`,
  };
}

/** The small "Google Maps · Apple Maps" links after a course name in a list. */
function mapLinksHtml(course, region) {
  const m = mapLinks(course, region);
  const own = course.research || {};
  const site = safeUrl(own.website && own.website.url);
  const map = safeUrl(own.map && own.map.url);
  const links = [
    site && `<a href="${esc(site)}" rel="nofollow noopener">Website</a>`,
    map && `<a href="${esc(map)}" rel="nofollow noopener">Course map</a>`,
    `<a href="${esc(m.google)}" rel="nofollow noopener">Google Maps</a>`,
    `<a href="${esc(m.apple)}" rel="nofollow noopener">Apple Maps</a>`,
  ].filter(Boolean);
  const have = [site && 'website', map && 'map'].filter(Boolean).join(' ');
  const tag = course.id ? ` data-course="${esc(course.id)}" data-have="${have}"` : '';
  return ` <span class="maps"${tag}>${links.join(' &middot; ')}</span>`;
}

/**
 * A small script for pages that list courses: it asks the database (a public read of the accepted rows, the same one the
 * app uses) for the Website and Course map links of the listed courses that had none when the page was built, and adds
 * them, so a finding from last night shows without waiting for the next rebuild. The page is complete without it (the
 * links built in are what search engines see); if the request fails nothing changes. The address and key are the public
 * ones the app ships with.
 */
function liveLinksScript(config) {
  if (!config.supabaseUrl || !config.supabaseKey) return '';
  const settings = JSON.stringify({ url: config.supabaseUrl.replace(/\/$/, ''), key: config.supabaseKey }).replace(/</g, '\\u003c');
  return `<script>
(function () {
  var S = ${settings};
  var spans = document.querySelectorAll('.maps[data-course]');
  var missing = {}, ids = [];
  for (var i = 0; i < spans.length; i++) {
    var have = (spans[i].getAttribute('data-have') || '').split(' ');
    if (have.indexOf('website') < 0 || have.indexOf('map') < 0) { var id = spans[i].getAttribute('data-course'); missing[id] = spans[i]; ids.push(id); }
  }
  function add(span, label, url) {
    var a = document.createElement('a');
    a.href = url; a.rel = 'nofollow noopener'; a.textContent = label;
    var links = [].slice.call(span.querySelectorAll('a')), order = ['Website', 'Course map', 'Google Maps', 'Apple Maps'];
    if (links.some(function (l) { return l.textContent === label; })) return;
    var before = null;
    for (var k = 0; k < links.length; k++) if (order.indexOf(links[k].textContent) > order.indexOf(label)) { before = links[k]; break; }
    span.setAttribute('data-have', ((span.getAttribute('data-have') || '') + ' ' + (label === 'Website' ? 'website' : 'map')).replace(/^ +/, ''));
    span.insertBefore(a, before);
    span.insertBefore(document.createTextNode(' \\u00b7 '), before);
  }
  function load(chunk) {
    var q = S.url + '/rest/v1/course_research?select=course_id,kind,url&status=eq.accepted&kind=in.(website,map)&course_id=in.(' + chunk.join(',') + ')';
    return fetch(q, { headers: { apikey: S.key, Authorization: 'Bearer ' + S.key } }).then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
      rows.forEach(function (r) {
        if (typeof r.url === 'string' && /^https:\\/\\/[^\\s]+$/.test(r.url) && missing[r.course_id]) add(missing[r.course_id], r.kind === 'map' ? 'Course map' : 'Website', r.url);
      });
    }).catch(function () {});
  }
  var pending = [];
  for (var j = 0; j < ids.length; j += 40) pending.push(load(ids.slice(j, j + 40)));
  Promise.all(pending).then(function () { if (window.dcRefilter) window.dcRefilter(); });
})();
</script>`;
}

/** One sentence of facts the list already holds: how many courses, in how many cities, and the leading city if there is one. */
function summary(region) {
  const noun = region.count === 1 ? 'course' : 'courses';
  const cities = [...region.cities.entries()].filter(([city]) => city !== 'Other').map(([city, list]) => ({ city, n: list.length }));
  if (cities.length < 2) return `${region.count} ${noun} listed in ${region.name}.`;
  cities.sort((a, b) => b.n - a.n || a.city.localeCompare(b.city));
  const lead = cities[0].n >= 2 && cities[0].n > cities[1].n ? ` Most are in ${cities[0].city} (${cities[0].n}).` : '';
  return `${region.count} ${noun} listed in ${region.name}, in ${cities.length} cities.${lead}`;
}

/** A schema.org Place for a listed course: its name and the address facts the area gives (city, region, country). */
function placeFor(course, region) {
  const address = { '@type': 'PostalAddress' };
  const { city } = splitArea(course.area);
  if (city) address.addressLocality = city;
  if (region.kind === 'country') address.addressCountry = region.name;
  else if (COUNTRY_CODE[region.kind]) {
    address.addressRegion = region.name;
    address.addressCountry = COUNTRY_CODE[region.kind];
  }
  return { '@type': 'Place', name: course.name, address };
}

/**
 * The filter for a region page: the search box matches a course's name or city, the checkboxes keep only courses with a website, a
 * course map or pars. Cities with nothing left are hidden along with their jump link, and the count says how many are shown.
 * The page lists every course without it. The live-links script calls window.dcRefilter after it adds a link, so a course found
 * since the build still passes the Website and Course map filters.
 */
function filterScript() {
  return `<script>
(function () {
  var el = function (id) { return document.getElementById(id); };
  var box = el('filters'), q = el('rq'), w = el('rw'), m = el('rm'), p = el('rp'), out = el('rcount');
  if (!box || !q) return;
  var items = [].slice.call(document.querySelectorAll('li[data-n]'));
  var cities = [].slice.call(document.querySelectorAll('.city'));
  var total = items.length;
  function have(li) { var s = li.querySelector('.maps'); return ((s && s.getAttribute('data-have')) || '').split(' '); }
  function apply() {
    var t = q.value.replace(/^\s+|\s+$/g, '').toLowerCase(), shown = 0;
    items.forEach(function (li) {
      var h = have(li);
      var ok = (!t || li.getAttribute('data-n').indexOf(t) >= 0) && (!w.checked || h.indexOf('website') >= 0) &&
        (!m.checked || h.indexOf('map') >= 0) && (!p.checked || li.hasAttribute('data-pars'));
      li.hidden = !ok;
      if (ok) shown++;
    });
    cities.forEach(function (c) {
      var any = !!c.querySelector('li:not([hidden])');
      c.hidden = !any;
      var link = document.querySelector('a[data-for="' + c.getAttribute('data-city') + '"]');
      if (link) link.hidden = !any;
    });
    out.textContent = (t || w.checked || m.checked || p.checked) ? shown + ' of ' + total + ' courses shown' : total + ' courses';
  }
  window.dcRefilter = apply;
  [q, w, m, p].forEach(function (x) { x.addEventListener(x === q ? 'input' : 'change', apply); });
  box.hidden = false;
  apply();
})();
</script>`;
}

function regionPage(region, config, allRegions = []) {
  const title = `Disc golf courses in ${region.name} | Discores`;
  const description = `${region.count} disc golf course${region.count === 1 ? '' : 's'} in ${region.name}. Find a course and keep score with Discores, free with no ads.`;
  const canonical = `${config.siteUrl}courses/${region.slug}.html`;
  const entries = [...region.cities.entries()];
  const cities = entries.map(([city, list]) => {
    // data-n is what the filter box matches (name and city); data-pars marks a course with a par list.
    const items = list.map((c) => {
      const attrs = ` data-n="${esc(`${c.name} ${city}`.toLowerCase())}"${pagePars(c) ? ' data-pars' : ''}`;
      return c.pageSlug
        ? `<li${attrs}><a href="c/${c.pageSlug}.html">${esc(c.name)}</a>${mapLinksHtml(c, region)}</li>`
        : `<li${attrs}>${esc(c.name)}${mapLinksHtml(c, region)}</li>`;
    }).join('\n');
    return `<div class="city" data-city="${cityId(city)}">\n<h2 id="${cityId(city)}">${esc(city)}</h2>\n<ul>\n${items}\n</ul>\n</div>`;
  }).join('\n');
  // A search box and Website / Course map / Pars filters for a place with enough courses to need them. Hidden until the script
  // runs, so the page is complete without it.
  const filters = region.count >= 8
    ? `<div class="filters" id="filters" hidden>
<input type="search" id="rq" placeholder="Search ${region.count} courses in ${esc(region.name)}" aria-label="Search courses in ${esc(region.name)} by name or city">
<span class="checks">Show only: <label><input type="checkbox" id="rw"> Website</label> <label><input type="checkbox" id="rm"> Course map</label> <label><input type="checkbox" id="rp"> Pars</label></span>
<p id="rcount" aria-live="polite"></p>
</div>`
    : '';
  // A long page is easier to use with a way to jump to a city.
  const jump = entries.length >= 4
    ? `<p class="jump">Jump to: ${entries.map(([city]) => `<a href="#${cityId(city)}" data-for="${cityId(city)}">${esc(city)}</a>`).join(' ')}</p>\n`
    : '';
  const elsewhere = allRegions.filter((r) => r.slug !== region.slug && r.kind !== 'other').slice(0, 8);
  const more = elsewhere.length
    ? `<h2>Disc golf courses in other places</h2>\n<p>${elsewhere.map((r) => `<a href="${r.slug}.html">${esc(r.name)}</a> (${r.count})`).join(' &middot; ')}. <a href="index.html">All places</a></p>`
    : '';
  const jsonLd = [
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Discores', item: config.siteUrl },
        { '@type': 'ListItem', position: 2, name: 'Courses', item: `${config.siteUrl}courses/index.html` },
        { '@type': 'ListItem', position: 3, name: region.name, item: canonical },
      ],
    },
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: title,
      itemListElement: [...region.cities.values()].flat().slice(0, 100).map((c, i) => ({
        '@type': 'ListItem', position: i + 1, item: placeFor(c, region),
      })),
    },
  ];
  const body = `<h1>Disc golf courses in ${esc(region.name)}</h1>
<p>${esc(summary(region))} Pars and hole details are filled in as players confirm them in the app.</p>
${cta(config)}
${filters}
${jump}${cities}
${more}
${region.count >= 8 ? filterScript() : ''}
${liveLinksScript(config)}`;
  return { path: `courses/${region.slug}.html`, html: shell({ title, description, canonical, body, depth: 1, jsonLd }), url: canonical };
}

/** The id a city's heading gets, for the jump links. */
const cityId = (city) => `city-${slug(city)}`;

/** " The most are in Texas (262), Michigan (217) and ..." from the grouped regions, or nothing if there are too few places. */
function leading(regions) {
  const top = regions.filter((r) => r.kind !== 'other').slice(0, 3);
  if (top.length < 3) return '';
  return ` The most are in ${top[0].name} (${top[0].count}), ${top[1].name} (${top[1].count}) and ${top[2].name} (${top[2].count}).`;
}

function indexPage(regions, config) {
  const title = 'Disc golf courses | Discores';
  const total = regions.reduce((n, r) => n + r.count, 0);
  const description = `Browse ${total} disc golf courses by state and country, and keep score with Discores.`;
  const canonical = `${config.siteUrl}courses/index.html`;
  const group = (label, kinds) => {
    const list = regions.filter((r) => kinds.includes(r.kind));
    if (!list.length) return '';
    return `<h2 id="${slug(label)}">${label}</h2>\n<ul>\n${list.sort((a, b) => a.name.localeCompare(b.name)).map((r) =>
      `<li><a href="${r.slug}.html">${esc(r.name)}</a> (${r.count})</li>`).join('\n')}\n</ul>`;
  };
  const body = `<h1>Disc golf courses</h1>
<p>${total} courses, by place. Pick one to see what is listed there.${leading(regions)}</p>
${cta(config)}
${group('United States', ['US state'])}
${group('Canada', ['province'])}
${group('Australia', ['state'])}
${group('Countries', ['country'])}
${group('Elsewhere', ['other'])}`;
  return { path: 'courses/index.html', html: shell({ title, description, canonical, body, depth: 1 }), url: canonical };
}

/** Straight-line miles between two positions. */
function milesBetween(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const exactPoint = (c) => (c.exact && Number.isFinite(c.exact.lat) && Number.isFinite(c.exact.lon) && Math.abs(c.exact.lat) <= 90 && Math.abs(c.exact.lon) <= 180 ? c.exact : null);

/** The nearest courses (up to `limit`, within `maxMiles`) to the one at `from`, each with its page when it has one. */
function nearestCourses(course, from, all, limit = 6, maxMiles = 60) {
  const out = [];
  for (const o of all) {
    if (o === course || o.id === course.id) continue;
    const p = exactPoint(o);
    if (!p || Math.abs(p.lat - from.lat) > 1.2) continue;   // about 80 miles: a cheap cut before the exact distance
    const miles = milesBetween(from, p);
    if (miles <= maxMiles) out.push({ name: o.name, area: o.area, pageSlug: o.pageSlug, miles });
  }
  return out.sort((a, b) => a.miles - b.miles || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Directions to the course's own public position (not the rounded one): Google Maps and Apple Maps. */
function directionLinks(point) {
  const at = `${point.lat},${point.lon}`;
  return { google: `https://www.google.com/maps/dir/?api=1&destination=${at}`, apple: `https://maps.apple.com/?daddr=${at}` };
}

/** "Where this came from" for a found website or map: its own or its park's site, or a third-party page. */
function foundNote(found) {
  const host = hostOf(found.url);
  return found.authoritative
    ? `From the course's own, its park's or its club's page${host ? ` (${esc(host)})` : ''}.`
    : `From ${host ? esc(host) : 'a web page'}, a page about the course rather than the course's own.`;
}

function coursePage(course, region, config, nearby = []) {
  const info = pagePars(course);
  const place = course.area || region.name;
  const research = course.research || {};
  const website = safeUrl(research.website && research.website.url);
  const courseMap = safeUrl(research.map && research.map.url);
  const point = exactPoint(course);
  const pars = info ? info.pars : null;
  const total = pars ? pars.reduce((a, b) => a + b, 0) : 0;
  const hosts = info ? info.sources.map(hostOf).filter(Boolean) : [];
  const title = `${course.name}, ${place} | Disc golf course | Discores`;
  const lead = pars
    ? `${course.name} in ${place}: ${pars.length} holes, par ${total}${info.confirmed ? ', confirmed by players' : ` as listed by ${hosts[0]}. Not yet confirmed by players`}.`
    : `${course.name} in ${place}: ${[website && 'website', courseMap && 'course map', point && 'directions'].filter(Boolean).join(', ')}.`;
  const description = `${lead} Keep score with Discores.`;
  const canonical = `${config.siteUrl}courses/c/${course.pageSlug}.html`;

  const facts = [];
  if (website) facts.push(`<li><strong>Website:</strong> <a href="${esc(website)}" rel="nofollow noopener">${esc(hostOf(website) || website)}</a>. ${foundNote({ ...research.website, url: website })} Found by an automatic search and not checked by hand.</li>`);
  if (courseMap) facts.push(`<li><strong>Course map:</strong> <a href="${esc(courseMap)}" rel="nofollow noopener">${esc(hostOf(courseMap) || courseMap)}</a>. ${foundNote({ ...research.map, url: courseMap })} Found by an automatic search and not checked by hand.</li>`);
  if (point) {
    const d = directionLinks(point);
    facts.push(`<li><strong>Location:</strong> <a href="../map.html?lat=${point.lat}&amp;lon=${point.lon}">see it on the course map</a> &middot; Directions: <a href="${esc(d.google)}" rel="nofollow noopener">Google Maps</a> &middot; <a href="${esc(d.apple)}" rel="nofollow noopener">Apple Maps</a>.</li>`);
  }
  const parsBlock = pars
    ? `<h2>Pars</h2>
${info.confirmed
    ? '<p>Pars confirmed by players in the Discores app.</p>'
    : `<p>Pars as listed by ${info.sources.map((u) => `<a href="${esc(u)}" rel="nofollow noopener">${esc(hostOf(u) || u)}</a>`).join(', ')}. These are <strong>not yet confirmed by players</strong>; pars are confirmed once players in the Discores app agree on them.</p>`}
<div style="overflow-x:auto"><table><tr><th>Hole</th>${pars.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr><tr><th>Par</th>${pars.map((p) => `<td>${p}</td>`).join('')}</tr></table></div>`
    : '';
  const near = nearby.length
    ? `<h2>Other courses nearby</h2>
<ul>
${nearby.map((n) => `<li>${n.pageSlug ? `<a href="${n.pageSlug}.html">${esc(n.name)}</a>` : esc(n.name)}${n.area ? ` <span class="maps">${esc(n.area)}</span>` : ''} <span class="maps">${n.miles < 10 ? n.miles.toFixed(1) : Math.round(n.miles)} miles away</span></li>`).join('\n')}
</ul>`
    : '';
  const crumbs = `<p class="crumbs"><a href="../index.html">Courses</a> &rsaquo; <a href="../${region.slug}.html">${esc(region.name)}</a></p>`;
  const jsonLd = [
    { '@context': 'https://schema.org', ...placeFor(course, region), ...(website ? { url: website } : {}),
      ...(point ? { geo: { '@type': 'GeoCoordinates', latitude: point.lat, longitude: point.lon } } : {}) },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Courses', item: `${config.siteUrl}courses/index.html` },
        { '@type': 'ListItem', position: 2, name: region.name, item: `${config.siteUrl}courses/${region.slug}.html` },
        { '@type': 'ListItem', position: 3, name: course.name, item: canonical },
      ],
    },
  ];
  const body = `${crumbs}
<h1>${esc(course.name)}</h1>
<p>${esc(place)}${pars ? ` · ${pars.length} holes · par ${total}` : ''}${mapLinksHtml(course, region)}</p>
${facts.length ? `<h2>What we know</h2>\n<ul>\n${facts.join('\n')}\n</ul>` : ''}
${parsBlock}
${cta(config, course.name)}
${near}
<p><a href="../${region.slug}.html">More disc golf courses in ${esc(region.name)}</a></p>
${liveLinksScript(config)}`;
  return { path: `courses/c/${course.pageSlug}.html`, html: shell({ title, description, canonical, body, depth: 2, jsonLd, appArgument: `discores://course/${course.id}` }), url: canonical };
}

/** Everything to write: the region pages, the index, a page per course with confirmed pars, the sitemap and robots.txt. */
function buildCourseSite(courses, config) {
  const cfg = { siteUrl: config.siteUrl.endsWith('/') ? config.siteUrl : `${config.siteUrl}/`,
    appStoreUrl: config.appStoreUrl || '', playStoreUrl: config.playStoreUrl || '',
    supabaseUrl: config.supabaseUrl || '', supabaseKey: config.supabaseKey || '' };
  const regions = groupCourses(courses);
  const everyListed = regions.flatMap((r) => [...r.cities.values()].flat());
  const files = [indexPage(regions, cfg)];
  for (const region of regions) {
    files.push(regionPage(region, cfg, regions));
    for (const list of region.cities.values()) {
      for (const c of list) {
        if (!c.pageSlug) continue;
        const at = exactPoint(c);
        files.push(coursePage(c, region, cfg, at ? nearestCourses(c, at, everyListed) : []));
      }
    }
  }
  // The course map page and its data (every course with a public exact position, once per name and area).
  const mapCourses = regions.flatMap((r) => [...r.cities.values()].flat());
  const rows = mapRows(mapCourses);
  const mapFile = { path: 'courses/map.html', html: mapPage(cfg, shell), url: `${cfg.siteUrl}courses/map.html` };
  files.push(mapFile);
  const pinFile = { path: 'courses/pin.html', html: pinPage(cfg, shell), url: `${cfg.siteUrl}courses/pin.html` };
  // The pin picker is a tool the app opens, not a page to find in search: it is in neither the sitemap nor the index.
  const urls = [cfg.siteUrl, ...files.map((f) => f.url)];
  files.push(pinFile);
  // The page the owner's Instagram review email links to: a tool, so also in neither the sitemap nor the index.
  files.push({ path: 'courses/approve.html', html: approvePage(cfg, shell), url: `${cfg.siteUrl}courses/approve.html` });
  // Live numbers for the home page (its script fills them in): totals, what the data holds, and the count per place.
  const everyCourse = mapCourses;
  const has = (c, kind) => !!(safeUrl(c.research && c.research[kind] && c.research[kind].url));
  const countries = new Set(regions.map((r) => (r.kind === 'country' ? r.slug : COUNTRY_CODE[r.kind] || null)).filter(Boolean));
  const stats = {
    courses: everyCourse.length, countries: countries.size,
    website: everyCourse.filter((c) => has(c, 'website')).length, map: everyCourse.filter((c) => has(c, 'map')).length,
    pars: everyCourse.filter((c) => !!pagePars(c)).length,
    places: {
      ...Object.fromEntries(regions.map((r) => [r.slug, r.count])),
      // Canada and Australia are listed by province and state; the home page also links to the country.
      canada: regions.filter((r) => r.kind === 'province').reduce((n, r) => n + r.count, 0) || undefined,
      australia: regions.filter((r) => r.kind === 'state').reduce((n, r) => n + r.count, 0) || undefined,
    },
  };
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${cfg.siteUrl}sitemap.xml\n`;
  return {
    files: [...files.map(({ path, html }) => ({ path, content: html })),
      { path: 'courses/map-data.json', content: JSON.stringify(rows) },
      { path: 'courses/stats.json', content: JSON.stringify(stats) },
      { path: 'sitemap.xml', content: sitemap }, { path: 'robots.txt', content: robots }],
    regions: regions.length, courses: regions.reduce((n, r) => n + r.count, 0), mapped: rows.length,
    coursePages: files.filter((f) => f.path.startsWith('courses/c/')).length,
  };
}

module.exports = { hasPage, nearestCourses, milesBetween, US_STATES, COUNTRIES, slug, splitArea, regionFor, groupCourses, buildCourseSite, mapLinks, pagePars };
