const { pinPage } = require('./coursePin');
const { buildCourseSite } = require('./courseSite');

const config = { siteUrl: 'https://example.test/Discores/', appStoreUrl: '', playStoreUrl: '', supabaseUrl: '', supabaseKey: '' };
const shell = (p) => `<html>${p.head || ''}<body>${p.body}</body></html>`;

describe('the pin picker page', () => {
  const page = pinPage(config, shell);

  it('asks for the first hole and offers search, tapping, dragging and the location', () => {
    expect(page).toContain('Put the pin on the first hole');
    expect(page).toContain('id="searchform"');
    expect(page).toContain('draggable: true');
    expect(page).toContain("map.on('click'");
    expect(page).toContain('navigator.geolocation.getCurrentPosition');
    expect(page).toContain('Use my location (stand on the first hole)');
  });

  it('keeps search engines out and loads the map library pinned with integrity hashes', () => {
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).toContain('integrity="sha384-');
    expect(page).toContain('leaflet/1.9.4/leaflet.min.js');
  });

  it('hands the position back to the app, or to a discores:// address only', () => {
    expect(page).toContain('window.ReactNativeWebView.postMessage');
    expect(page).toContain("back.indexOf('discores://') === 0");
    expect(page).not.toContain('location.href = params.get');
  });

  it('inside the app, asks the app for the location permission and waits for it to say go', () => {
    expect(page).toContain("postMessage(JSON.stringify({ type: 'gps' }))");
    expect(page).toContain('window.__gpsGo = startGps');
  });

  it('wants the map zoomed in before a spot can be used', () => {
    expect(page).toContain('var MIN_ZOOM = 16');
    expect(page).toContain('Zoom in closer so the pin is on the first hole.');
  });
});

describe('the pin picker in the built site', () => {
  const site = buildCourseSite([{ id: '1', name: 'Maple Hill', area: 'Raleigh, NC', location: null, exact: { lon: -78.6, lat: 35.8 }, verifiedPars: null, research: null }], config);
  const file = (p) => site.files.find((f) => f.path === p)?.content;

  it('is written, but is not in the sitemap', () => {
    expect(file('courses/pin.html')).toContain('<h1>Place the course</h1>');
    expect(file('sitemap.xml')).not.toContain('pin.html');
    expect(file('sitemap.xml')).toContain('map.html');
  });
});
