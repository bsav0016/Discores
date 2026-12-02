// The pin picker (courses/pin.html): a small page where someone places a course on the map, by typing a place, by tapping or
// dragging a pin, or by typing and then adjusting. The app (and later the website) opens it to get a position for a course
// a player adds. They are asked to put the pin on the first hole, which is where a player starts and the best single point
// for a course. The page only works out a position; it sends nothing to Discores. It hands the result back by
//   * window.ReactNativeWebView.postMessage(JSON) when shown inside the app ({lat, lng} for a chosen spot; {type:'gps'} to ask
//     the app for the phone's location permission, which the app answers by calling window.__gpsGo()), or
//   * a redirect to the `return` address with lat and lng added, when opened in a browser (only `discores://` addresses are
//     accepted, so the page cannot be used to send people elsewhere), or
//   * nothing but the text shown on the page, when opened on its own.
// Query: ?q=<name and area to search for first>&lat=&lng=<where to start>&return=discores://...
// It contacts OpenStreetMap (map tiles and the Nominatim place search) and cdnjs (the pinned map library), like the course map.

const { SRI } = require('./courseMap');

const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';

const PIN_CSS = `
  .pinbar { display:flex; gap:8px; margin-bottom:8px; }
  .pinbar input { flex:1; padding:10px 12px; border:1.5px solid var(--line); border-radius:10px; background:var(--card); color:var(--ink); font-size:16px; }
  .pinbar button, .use { padding:10px 14px; border:0; border-radius:10px; background:var(--brand); color:var(--bg); font-size:15px; cursor:pointer; }
  .alt { background:transparent; color:var(--brand); border:1.5px solid var(--brand); padding:8px 12px; border-radius:10px; font-size:15px; cursor:pointer; }
  .use:disabled { opacity:.45; cursor:default; }
  .hint { background:var(--bg); border:1px solid var(--line); border-radius:12px; padding:8px 12px; margin:8px 0; font-size:14px; }
  #results { list-style:none; padding:0; margin:0 0 8px; }
  #results li button { width:100%; text-align:left; background:var(--bg); color:var(--ink); border:1px solid var(--line); border-radius:10px; padding:8px 12px; margin:4px 0; font-size:14px; cursor:pointer; }
  #pinmap { height:360px; border-radius:14px; border:1px solid var(--line); }
  .pinfoot { display:flex; align-items:center; gap:12px; margin-top:10px; flex-wrap:wrap; }
  #where { color:var(--muted); font-size:14px; flex:1; }
  @media (max-width:600px) { main { padding:8px 8px 32px; } article { padding:4px 12px 14px; border-radius:12px; } #pinmap { height:52vh; } }
`;

function pinPage(config, shell) {
  const title = 'Place a course on the map | Discores';
  const description = 'Place a disc golf course on the map by searching for it or dropping a pin on its first hole.';
  const head = [
    '<meta name="robots" content="noindex">',
    `<link rel="stylesheet" href="${LEAFLET}leaflet.min.css" integrity="${SRI.leafletCss}" crossorigin="anonymous">`,
  ].join('\n');
  const body = `<h1>Place the course</h1>
<p class="hint"><strong>Put the pin on the first hole</strong> (the first tee or basket). Search for the course or the park, tap the map, or, if you are at the course, use your location; then drag the pin to adjust it. Zoom in until you can see the paths and the park.</p>
<form class="pinbar" id="searchform"><input id="q" type="search" placeholder="Search a course, park or address" aria-label="Search a place"><button type="submit">Search</button></form>
<p><button id="gps" type="button" class="alt">Use my location (stand on the first hole)</button></p>
<ul id="results"></ul>
<div id="pinmap" role="application" aria-label="Map: tap to place the pin"></div>
<div class="pinfoot"><span id="where" aria-live="polite">No pin yet.</span><button id="use" type="button" class="use" disabled>Use this spot</button></div>
<p class="note">Map and place search by OpenStreetMap contributors. What you type in the search box is sent to them. The spot you choose, including a location you share from your device, stays on your device until you save the course.</p>
<script src="${LEAFLET}leaflet.min.js" integrity="${SRI.leafletJs}" crossorigin="anonymous"></script>
<script>
(function () {
  var params = new URLSearchParams(location.search);
  var el = function (id) { return document.getElementById(id); };
  var num = function (v) { var n = parseFloat(v); return isFinite(n) ? n : null; };
  var startLat = num(params.get('lat')), startLng = num(params.get('lng'));
  var MIN_ZOOM = 16;   // close enough to tell a first hole from the next park
  var map = L.map('pinmap', { worldCopyJump: true }).setView(startLat != null && startLng != null ? [startLat, startLng] : [30, -20], startLat != null ? 17 : 2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  var marker = null, accuracy = null;
  function status() {
    if (!marker) { el('where').textContent = 'No pin yet.'; el('use').disabled = true; return; }
    var p = marker.getLatLng(), close = map.getZoom() >= MIN_ZOOM;
    var gps = accuracy != null ? ' (GPS accurate to about ' + Math.round(accuracy) + ' m' + (accuracy > 50 ? ', so drag the pin onto the first hole' : '') + ')' : '';
    el('where').textContent = close ? 'Pin at ' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) + gps : 'Zoom in closer so the pin is on the first hole.';
    el('use').disabled = !close;
  }
  function place(lat, lng, zoom) {
    if (!marker) {
      marker = L.marker([lat, lng], { draggable: true, title: 'First hole' }).addTo(map);
      marker.on('dragend', function () { accuracy = null; status(); });
    } else marker.setLatLng([lat, lng]);
    if (zoom) map.setView([lat, lng], Math.max(map.getZoom(), zoom));
    status();
  }
  map.on('click', function (e) { accuracy = null; place(e.latlng.lat, e.latlng.lng); });
  map.on('zoomend', status);
  if (startLat != null && startLng != null) place(startLat, startLng);
  function search(text) {
    text = String(text || '').replace(/^\\s+|\\s+$/g, ''); if (!text) return;
    el('results').innerHTML = '<li class="note">Searching...</li>';
    fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&q=' + encodeURIComponent(text)).then(function (r) { return r.json(); }).then(function (a) {
      var list = el('results'); list.innerHTML = '';
      if (!a || !a.length) { list.innerHTML = '<li class="note">No place found. Try the town, or tap the map.</li>'; return; }
      a.forEach(function (r) {
        var li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button'; b.textContent = r.display_name;
        b.onclick = function () { place(+r.lat, +r.lon, 17); list.innerHTML = ''; };
        li.appendChild(b); list.appendChild(li);
      });
    }).catch(function () { el('results').innerHTML = '<li class="note">The place search is not available right now. Tap the map to place the pin.</li>'; });
  }
  function startGps() {
    if (!navigator.geolocation) { el('where').textContent = 'This browser cannot share a location. Search or tap the map instead.'; return; }
    el('where').textContent = 'Finding your location...';
    navigator.geolocation.getCurrentPosition(function (p) {
      place(p.coords.latitude, p.coords.longitude, 18); accuracy = p.coords.accuracy; status();
    }, function () { el('where').textContent = 'Location was not shared. Search or tap the map instead.'; }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }
  // In the app: ask the app to get the phone's location permission, and wait for it to call window.__gpsGo.
  window.__gpsGo = startGps;
  el('gps').onclick = function () {
    if (window.ReactNativeWebView) { el('where').textContent = 'Asking for your location...'; window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'gps' })); return; }
    startGps();
  };
  el('searchform').onsubmit = function (e) { e.preventDefault(); search(el('q').value); };
  var first = params.get('q'); if (first) { el('q').value = first; if (startLat == null) search(first); }
  el('use').onclick = function () {
    if (!marker) return;
    var p = marker.getLatLng(), lat = Math.round(p.lat * 1e6) / 1e6, lng = Math.round(p.lng * 1e6) / 1e6;
    if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({ lat: lat, lng: lng })); return; }
    var back = params.get('return');
    if (back && back.indexOf('discores://') === 0) { location.href = back + (back.indexOf('?') < 0 ? '?' : '&') + 'lat=' + lat + '&lng=' + lng; return; }
    el('where').textContent = 'Chosen: ' + lat + ', ' + lng;
  };
})();
</script>`;
  return shell({ title, description, canonical: `${config.siteUrl}courses/pin.html`, body, depth: 1, jsonLd: null, head, wide: false, extraCss: PIN_CSS });
}

module.exports = { pinPage };
