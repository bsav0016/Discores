// The public course map (courses/map.html): every course with a public position on a world map that can be zoomed or searched
// by place and radius, with the courses in view listed below it with their website, course map and listed pars.
//
// What the page reads: courses/map-data.json (written with the pages: name, area, position, id and what was found when the
// site was built) and, when the page opens, the accepted rows of course_research from the database (a public read, the
// same one the app uses), so a finding made since the build shows without waiting for a rebuild.
// Only courses whose exact position is public are on the map (courses from OpenStreetMap and Overture, and courses a
// player added and chose to share, see migration 0036); a course with only a rounded position is not shown.
// Third parties the page contacts: OpenStreetMap (map tiles, and Nominatim when a place is searched) and the library host
// cdnjs (Leaflet, pinned and checked by an integrity hash). None sets a cookie; they do see the visitor's address.

const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
const CLUSTER = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/';
const SRI = {
  leafletCss: 'sha384-c6Rcwz4e4CITMbu/NBmnNS8yN2sC3cUElMEMfP3vqqKFp7GOYaaBBCqmaWBjmkjb',
  leafletJs: 'sha384-NElt3Op+9NBMCYaef5HxeJmU4Xeard/Lku8ek6hoPTvYkQPh3zLIrJP7KiRocsxO',
  clusterCss: 'sha384-uIZNAcoEHVWMk8LrCSX95DJk6FQzH6zG00LQC9BykRY1UKKpkDzDhbDLYQ1Ho3mI',
  clusterDefaultCss: 'sha384-NyCa0nBOjmCqS9HwLKpE7yqy2HVG6PN/cDyAAIdPijDlUH6jCfqX6ydzXFTA/L/l',
  clusterJs: 'sha384-SIh+qcEBNMda8tT+rx66aCBuWtVYMVzRABqhK4eeQh4pjDHoRdVx8nYU4LQ5eGzI',
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HTTPS = /^https:\/\/[^\s]+$/;
const safeUrl = (u) => (typeof u === 'string' && u.length <= 500 && HTTPS.test(u) ? u : null);

/**
 * The rows of map-data.json: [id, name, area, lat, lon, website, map, pars]. `courses` are the courses as the site builder has
 * them (id, name, area, exact: { lon, lat } or null, research); the caller passes them already de-duplicated. A course with no
 * public exact position, or an impossible one, is left out.
 */
function mapRows(courses) {
  const rows = [];
  for (const c of courses) {
    const p = c.exact;
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) continue;
    const r = c.research || {};
    const pars = r.pars && Array.isArray(r.pars.pars) && r.pars.pars.length ? r.pars.pars : null;
    rows.push([
      c.id, String(c.name), c.area ? String(c.area) : '', Math.round(p.lat * 1e6) / 1e6, Math.round(p.lon * 1e6) / 1e6,
      safeUrl(r.website && r.website.url), safeUrl(r.map && r.map.url), pars,
    ]);
  }
  return rows;
}

/** The page. `config` has siteUrl and the public database address and key (supabaseUrl, supabaseKey). */
function mapPage(config, shell, moreInfo = {}) {
  const settings = JSON.stringify({ url: String(config.supabaseUrl || '').replace(/\/$/, ''), key: config.supabaseKey || '' }).replace(/</g, '\\u003c');
  const title = 'Disc golf course map | Discores';
  const description = 'A map of disc golf courses around the world. Zoom or search a place and a radius to find courses, with their websites, course maps and pars where known.';
  const head = [
    `<link rel="stylesheet" href="${LEAFLET}leaflet.min.css" integrity="${SRI.leafletCss}" crossorigin="anonymous">`,
    `<link rel="stylesheet" href="${CLUSTER}MarkerCluster.min.css" integrity="${SRI.clusterCss}" crossorigin="anonymous">`,
    `<link rel="stylesheet" href="${CLUSTER}MarkerCluster.Default.min.css" integrity="${SRI.clusterDefaultCss}" crossorigin="anonymous">`,
  ].join('\n');
  const body = `<h1>Disc golf course map</h1>
<p>Every course Discores knows about, on a map. Zoom, or search a place and pick a radius: the courses below follow the map. Websites and course maps are found by an automatic search and are not checked by hand; pars are shown only when they are listed on a web page and are not confirmed by players.</p>
<div class="mapbar">
  <input id="q" type="search" placeholder="Search a city, address or zip" aria-label="Search a place">
  <label>Within <select id="r" aria-label="Radius in miles"><option>10</option><option selected>25</option><option>50</option><option>100</option><option>250</option></select> miles</label>
  <button id="go" type="button">Search</button><button id="here" type="button" class="alt">Use my location</button>
</div>
<div class="mapfilters">Show only: <label><input type="checkbox" id="fs"> Website</label> <label><input type="checkbox" id="fm"> Course map</label> <label><input type="checkbox" id="fp"> Pars</label></div>
<div id="map" role="application" aria-label="Map of disc golf courses"></div>
<p class="count"><span id="count" aria-live="polite"></span> <button id="clear" type="button" class="alt small" hidden>Clear radius</button></p>
<div id="list"></div>
<p><button id="more" type="button" class="alt" hidden>Show more</button></p>
<p class="note">Map tiles and place search by OpenStreetMap contributors. The page contacts them, and the host of the map library, when it opens; none of them sets a cookie. Use my location asks your browser for permission and the position stays in your browser.</p>
<noscript><p>The map needs JavaScript. Courses are also listed by region on the <a href="index.html">courses page</a>.</p></noscript>
<script src="${LEAFLET}leaflet.min.js" integrity="${SRI.leafletJs}" crossorigin="anonymous"></script>
<script src="${CLUSTER}leaflet.markercluster.min.js" integrity="${SRI.clusterJs}" crossorigin="anonymous"></script>
<script>
(function () {
  var S = ${settings};
  var DATA = [];   // [id, name, area, lat, lon, website, map, pars]
  var byId = {};
  var map = L.map('map', { worldCopyJump: true }).setView([30, -20], 2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  var cluster = L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 50 });
  map.addLayer(cluster);
  var ring = null, center = null, radiusMi = null, busy = false, shown = 40;
  var el = function (id) { return document.getElementById(id); };
  var fs = el('fs'), fm = el('fm'), fp = el('fp');
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var okUrl = function (u) { return typeof u === 'string' && /^https:\\/\\/[^\\s]+$/.test(u) ? u : null; };
  function miles(a, b, c, d) {
    var R = 3958.8, p = Math.PI / 180, x = (c - a) * p, y = (d - b) * p;
    var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * p) * Math.cos(c * p) * Math.sin(y / 2) * Math.sin(y / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function wanted(d) { return (!fs.checked || d[5]) && (!fm.checked || d[6]) && (!fp.checked || d[7]); }
  function draw() {
    cluster.clearLayers();
    var ms = [];
    DATA.forEach(function (d) {
      if (!wanted(d)) return;
      ms.push(L.marker([d[3], d[4]], { title: d[1] }).bindPopup('<b>' + esc(d[1]) + '</b><br>' + esc(d[2])));
    });
    cluster.addLayers(ms);
    list(true);
  }
  function list(reset) {
    if (reset) shown = 40;
    var b = map.getBounds(), out = [];
    DATA.forEach(function (d) {
      if (!wanted(d)) return;
      var inside = radiusMi != null ? miles(center.lat, center.lng, d[3], d[4]) <= radiusMi : b.contains([d[3], d[4]]);
      if (inside) out.push(d);
    });
    out.sort(function (x, y) { return (!!y[5] + !!y[6] + !!y[7]) - (!!x[5] + !!x[6] + !!x[7]) || x[1].localeCompare(y[1]); });
    el('count').textContent = out.length + ' course' + (out.length === 1 ? '' : 's') + (radiusMi != null ? ' within ' + radiusMi + ' miles' : ' in this view');
    el('list').innerHTML = out.slice(0, shown).map(function (d) {
      var q = encodeURIComponent(d[1] + (/disc|frisbee|dgc|frolf/i.test(d[1]) ? '' : ' disc golf') + ' ' + d[2]);
      var site = okUrl(d[5]), mp = okUrl(d[6]);
      return '<div class="course"><span class="n">' + esc(d[1]) + '</span>' +
        '<span class="badge' + (site ? ' on' : '') + '">Website</span><span class="badge' + (mp ? ' on' : '') + '">Map</span><span class="badge' + (d[7] ? ' on' : '') + '">Pars</span>' +
        '<div class="a">' + esc(d[2]) + '</div><div class="links">' +
        (site ? '<a href="' + esc(site) + '" rel="nofollow noopener">Website</a>' : '') + (mp ? '<a href="' + esc(mp) + '" rel="nofollow noopener">Course map</a>' : '') +
        '<a href="https://www.google.com/maps/search/?api=1&amp;query=' + q + '" rel="nofollow noopener">Google Maps</a>' +
        '<a href="https://maps.apple.com/?q=' + q + '" rel="nofollow noopener">Apple Maps</a></div>' +
        (d[7] ? '<div class="pars">Pars as listed on a web page (not confirmed by players): ' + d[7].join(' ') + '</div>' : '') + '</div>';
    }).join('');
    el('more').hidden = out.length <= shown;
  }
  function setCenter(lat, lng) {
    center = L.latLng(lat, lng); radiusMi = Number(el('r').value);
    if (ring) map.removeLayer(ring);
    ring = L.circle(center, { radius: radiusMi * 1609.34, color: '#125c36', weight: 2, fillOpacity: 0.05 }).addTo(map);
    el('clear').hidden = false;
    busy = true; map.fitBounds(ring.getBounds()); setTimeout(function () { busy = false; list(true); }, 800);
    list(true);
  }
  // Zooming or dragging keeps the radius (the list stays the courses within it) until Clear radius or a new search.
  function clearRadius() { radiusMi = null; if (ring) { map.removeLayer(ring); ring = null; } el('clear').hidden = true; list(true); }
  [fs, fm, fp].forEach(function (x) { x.onchange = draw; });
  el('clear').onclick = clearRadius;
  map.on('moveend', function () { if (radiusMi == null && !busy) list(true); });
  el('r').onchange = function () { if (center) setCenter(center.lat, center.lng); };
  el('more').onclick = function () { shown += 40; list(false); };
  el('go').onclick = function () {
    var text = el('q').value.replace(/^\\s+|\\s+$/g, ''); if (!text) return;
    el('count').textContent = 'Searching...';
    fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(text)).then(function (r) { return r.json(); }).then(function (a) {
      if (a && a[0]) setCenter(+a[0].lat, +a[0].lon); else el('count').textContent = 'Could not find that place.';
    }).catch(function () { el('count').textContent = 'The place search is not available right now.'; });
  };
  el('q').addEventListener('keydown', function (e) { if (e.key === 'Enter') el('go').click(); });
  el('here').onclick = function () {
    if (!navigator.geolocation) { el('count').textContent = 'Your browser cannot share a location.'; return; }
    navigator.geolocation.getCurrentPosition(function (p) { setCenter(p.coords.latitude, p.coords.longitude); }, function () { el('count').textContent = 'Location was not shared.'; });
  };
  // Links from the home page: ?lat=&lon= centres on a course, ?q=place searches it, ?near=1 asks for the visitor's location, ?show=website|map|pars filters.
  function applyParams() {
    var p = new URLSearchParams(location.search), q = p.get('q'), show = p.get('show');
    if (show === 'website') fs.checked = true; else if (show === 'map') fm.checked = true; else if (show === 'pars') fp.checked = true;
    if (show) draw();
    var lat = parseFloat(p.get('lat')), lon = parseFloat(p.get('lon'));
    if (isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) { map.setView([lat, lon], 16); return; }
    if (q) { el('q').value = q.slice(0, 120); el('go').click(); }
    else if (p.get('near') === '1') el('here').click();
  }
  // Findings made since the page was built: the accepted rows, read in pages of 1000.
  function overlay(from) {
    return fetch(S.url + '/rest/v1/course_research?select=course_id,kind,url,pars&status=eq.accepted&order=id', { headers: { apikey: S.key, Authorization: 'Bearer ' + S.key, Range: from + '-' + (from + 999) } })
      .then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
        rows.forEach(function (r) {
          var d = byId[r.course_id]; if (!d) return;
          if (r.kind === 'website') d[5] = okUrl(r.url); else if (r.kind === 'map') d[6] = okUrl(r.url);
          else if (r.kind === 'pars' && r.pars && r.pars.length) d[7] = r.pars;
        });
        return rows.length === 1000 ? overlay(from + 1000) : null;
      });
  }
  fetch('map-data.json').then(function (r) { return r.json(); }).then(function (rows) {
    DATA = rows; rows.forEach(function (d) { byId[d[0]] = d; });
    draw();
    applyParams();
    if (S.url && S.key) overlay(0).then(draw).catch(function () {});
  }).catch(function () { el('count').textContent = 'The course list could not be loaded.'; });
})();
</script>`;
  return shell({ title, description, canonical: `${config.siteUrl}courses/map.html`, body, depth: 1, jsonLd: null, head, wide: true, extraCss: MAP_CSS, ...moreInfo });
}

const MAP_CSS = `
  .mapbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:10px; }
  .mapbar input[type=search] { flex:1 1 220px; padding:10px 12px; border:1.5px solid var(--line); border-radius:10px; background:var(--card); color:var(--ink); font-size:16px; }
  .mapbar button { padding:10px 14px; border:0; border-radius:10px; background:var(--brand); color:var(--bg); font-size:15px; cursor:pointer; }
  .mapbar button.alt, button.alt { background:transparent; color:var(--brand); border:1.5px solid var(--brand); }
  .mapbar label, .mapfilters { color:var(--muted); font-size:14px; }
  .mapfilters { margin-bottom:10px; } .mapfilters label { margin-right:10px; }
  #map { height:440px; border-radius:14px; border:1px solid var(--line); }
  .count { margin:14px 0 6px; font-weight:600; }
  .course { background:var(--bg); border:1px solid var(--line); border-radius:12px; padding:10px 14px; margin:8px 0; }
  .course .n { font-weight:600; } .course .a { color:var(--muted); font-size:14px; }
  .course .links { font-size:14px; margin-top:2px; } .course .links a { margin-right:12px; }
  .course .pars { font-size:13px; color:var(--muted); margin-top:2px; }
  .badge { display:inline-block; font-size:12px; padding:1px 8px; border-radius:99px; border:1px solid var(--line); color:var(--muted); margin-left:6px; }
  .badge.on { color:var(--brand); border-color:var(--brand); }
  .note { color:var(--muted); font-size:13px; }
  button.small { padding:4px 10px; font-size:13px; margin-left:8px; border-radius:8px; cursor:pointer; background:transparent; }
  @media (max-width:600px) { main { padding:12px 8px 48px; } article { padding:4px 12px 16px; border-radius:12px; } #map { height:380px; } }
`;

module.exports = { mapRows, mapPage, SRI };
