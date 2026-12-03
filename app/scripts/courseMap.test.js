const { mapRows, mapPage, SRI } = require('./courseMap');
const { buildCourseSite } = require('./courseSite');

const config = { siteUrl: 'https://example.test/Discores/', appStoreUrl: '', playStoreUrl: '', supabaseUrl: 'https://project.example/', supabaseKey: 'public-anon-key' };
const c = (id, name, area, over = {}) => ({ id, name, area, location: null, exact: { lon: -84.503712, lat: 38.040612 }, verifiedPars: null, research: null, ...over });

describe('mapRows', () => {
  it('lists each course with its exact position and what was found', () => {
    const rows = mapRows([
      c('1', 'Maple Hill', 'Raleigh, NC', {
        research: { website: { url: 'https://a.example/' }, map: { url: 'https://a.example/map.pdf' }, pars: { pars: [3, 4, 3] } },
      }),
    ]);
    expect(rows).toEqual([['1', 'Maple Hill', 'Raleigh, NC', 38.040612, -84.503712, 'https://a.example/', 'https://a.example/map.pdf', [3, 4, 3]]]);
  });

  it('leaves out courses with no public exact position or an impossible one', () => {
    const rows = mapRows([
      c('1', 'Private', 'X', { exact: null }),
      c('2', 'Off the map', 'X', { exact: { lon: 10, lat: 95 } }),
      c('3', 'Not a number', 'X', { exact: { lon: NaN, lat: 1 } }),
      c('4', 'Fine', null),
    ]);
    expect(rows.map((r) => r[0])).toEqual(['4']);
    expect(rows[0][2]).toBe('');
  });

  it('keeps only https links', () => {
    const [row] = mapRows([c('1', 'Links', 'X', { research: { website: { url: 'http://a.example/' }, map: { url: 'javascript:alert(1)' } } })]);
    expect(row.slice(5, 8)).toEqual([null, null, null]);
  });
});

describe('the map page', () => {
  const shell = (p) => `<html>${p.head || ''}<body>${p.body}</body></html>`;
  const page = mapPage(config, shell);

  it('loads the map library from a pinned version with integrity hashes', () => {
    expect(page).toContain('leaflet/1.9.4/leaflet.min.js" integrity="' + SRI.leafletJs + '"');
    expect(page).toContain('leaflet.markercluster/1.5.3/leaflet.markercluster.min.js" integrity="' + SRI.clusterJs + '"');
    expect(page).toContain('crossorigin="anonymous"');
  });

  it('reads the course list from map-data.json and the accepted research rows from the database, with the public key only', () => {
    expect(page).toContain("fetch('map-data.json')");
    expect(page).toContain('/rest/v1/course_research?select=course_id,kind,url,pars&status=eq.accepted');
    expect(page).toContain('"url":"https://project.example"');
    expect(page).toContain('public-anon-key');
  });

  it('does not close the script early on a hostile key', () => {
    expect(mapPage({ ...config, supabaseKey: 'k</script><b>' }, shell)).not.toContain('k</script>');
  });
});

describe('the map in the built site', () => {
  const courses = [c('1', 'Maple Hill', 'Raleigh, NC'), c('2', 'Hidden', 'Raleigh, NC', { exact: null }), c('3', 'Oak Run', 'Espoo, FI')];
  const site = buildCourseSite(courses, config);
  const file = (p) => site.files.find((f) => f.path === p)?.content;

  it('writes the page and its data, with only the courses that have a public position', () => {
    expect(file('courses/map.html')).toContain('<h1>Disc golf course map</h1>');
    expect(JSON.parse(file('courses/map-data.json')).map((r) => r[1]).sort()).toEqual(['Maple Hill', 'Oak Run']);
    expect(site.mapped).toBe(2);
  });

  it('adds the page to the sitemap and a Map link to every page', () => {
    expect(file('sitemap.xml')).toContain('<loc>https://example.test/Discores/courses/map.html</loc>');
    expect(file('courses/index.html')).toContain('<a href="../courses/map.html">Map</a>');
  });

  it('reads a place, the visitor location or a filter from the address, so the home page can open it', () => {
    const page = file('courses/map.html');
    expect(page).toContain("p.get('q')");
    expect(page).toContain("p.get('near') === '1'");
    expect(page).toContain("show === 'website'");
    expect(page).toContain('q.slice(0, 120)');
  });
});
