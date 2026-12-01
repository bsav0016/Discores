const { slug, splitArea, regionFor, groupCourses, buildCourseSite, mapLinks } = require('./courseSite');
const { parsePoint } = require('./build-courses');

const config = { siteUrl: 'https://example.test/Discores/', appStoreUrl: '', playStoreUrl: '' };
const c = (id, name, area, extra = {}) => ({ id, name, area, location: null, verifiedPars: null, ...extra });

describe('slug', () => {
  it('makes a safe lowercase name and never an empty one', () => {
    expect(slug('Sam Benn Disc Golf Course')).toBe('sam-benn-disc-golf-course');
    expect(slug('Mølndal Frisbeegolf & Pub')).toBe('molndal-frisbeegolf-and-pub');
    expect(slug('  ../..  ')).toBe('x');
    expect(slug('North Carolina')).toBe('north-carolina');
  });
});

describe('splitArea and regionFor', () => {
  it('splits a city and a code, and handles a bare code', () => {
    expect(splitArea('Aberdeen, NC')).toEqual({ city: 'Aberdeen', code: 'NC' });
    expect(splitArea('FI')).toEqual({ city: '', code: 'FI' });
    expect(splitArea('Washington, D.C., DC')).toEqual({ city: 'Washington, D.C.', code: 'DC' });
  });

  it('maps US states, Canadian provinces, Australian states and countries', () => {
    expect(regionFor('Aberdeen, NC', null)).toMatchObject({ name: 'North Carolina', kind: 'US state', city: 'Aberdeen' });
    expect(regionFor('Calgary, AB', null)).toMatchObject({ name: 'Alberta', kind: 'province' });
    expect(regionFor('Brisbane, QLD', null)).toMatchObject({ name: 'Queensland', kind: 'state' });
    expect(regionFor('Aal, NO', null)).toMatchObject({ name: 'Norway', kind: 'country' });
    expect(regionFor('Somewhere, ZZ', null)).toMatchObject({ name: 'Other places', kind: 'other' });
  });

  it('uses the position to tell shared codes apart', () => {
    const us = { lon: -75.5, lat: 39.1 };
    const eu = { lon: 10.0, lat: 51.0 };
    expect(regionFor('Dover, DE', us).name).toBe('Delaware');
    expect(regionFor('Bonn, DE', eu).name).toBe('Germany');
    expect(regionFor('Dover, DE', null).name).toBe('Delaware'); // no position: the American reading
    expect(regionFor('Fort Wayne, IN', { lon: -85, lat: 41 }).name).toBe('Indiana');
    expect(regionFor('Pune, IN', { lon: 73, lat: 18 }).name).toBe('India');
    expect(regionFor('Reno, CA', { lon: -119, lat: 39 }).name).toBe('California');
    expect(regionFor('Edmonton, CA', { lon: -113, lat: 53.5 }).name).toBe('Canada');
    expect(regionFor('Perth, WA', { lon: 115.8, lat: -31.9 }).name).toBe('Western Australia');
    expect(regionFor('Seattle, WA', { lon: -122, lat: 47 }).name).toBe('Washington');
    expect(regionFor('Bratislava, SK', { lon: 17, lat: 48 }).name).toBe('Slovakia');
    expect(regionFor('Regina, SK', { lon: -104, lat: 50 }).name).toBe('Saskatchewan');
  });
});

describe('groupCourses', () => {
  it('groups by region then city, sorted, and drops duplicates and nameless rows', () => {
    const regions = groupCourses([
      c('1', 'Zed Park', 'Raleigh, NC'), c('2', 'Alpha Park', 'Raleigh, NC'), c('3', 'Beta Park', 'Apex, NC'),
      c('4', 'Alpha Park', 'raleigh, nc'), c('5', '', 'Raleigh, NC'), c('6', 'Fin', 'Espoo, FI'),
    ]);
    expect(regions.map((r) => [r.name, r.count])).toEqual([['North Carolina', 3], ['Finland', 1]]);
    expect([...regions[0].cities.keys()]).toEqual(['Apex', 'Raleigh']);
    expect(regions[0].cities.get('Raleigh').map((x) => x.name)).toEqual(['Alpha Park', 'Zed Park']);
  });
});

describe('buildCourseSite', () => {
  const courses = [
    c('11111111-aaaa', 'Maple Hill', 'Raleigh, NC', { verifiedPars: [3, 4, 3] }),
    c('22222222-bbbb', 'Oak Run <script>', 'Raleigh, NC'),
    c('33333333-cccc', 'Kuusi', 'Espoo, FI'),
  ];
  const site = buildCourseSite(courses, config);
  const file = (p) => site.files.find((f) => f.path === p)?.content;

  it('writes the index, a page per region, a page only for confirmed pars, a sitemap and robots.txt', () => {
    expect(site.files.map((f) => f.path).sort()).toEqual([
      'courses/c/maple-hill-11111111.html', 'courses/finland.html', 'courses/index.html',
      'courses/north-carolina.html', 'robots.txt', 'sitemap.xml',
    ]);
    expect(site).toMatchObject({ regions: 2, courses: 3, coursePages: 1 });
  });

  it('lists courses on the region page, linking only the ones with a page, and escapes names', () => {
    const page = file('courses/north-carolina.html');
    expect(page).toContain('<a href="c/maple-hill-11111111.html">Maple Hill</a>');
    expect(page).toContain('<li>Oak Run &lt;script&gt; <span class="maps">');
    expect(page).not.toContain('<script>Oak');
    expect(page).toContain('<link rel="canonical" href="https://example.test/Discores/courses/north-carolina.html">');
    expect(page).toContain('© OpenStreetMap contributors');
  });

  it('shows real pars on a confirmed course page and never invents them for others', () => {
    const page = file('courses/c/maple-hill-11111111.html');
    expect(page).toContain('3 holes');
    expect(page).toContain('par 10');
    expect(page).toContain('<td>3</td><td>4</td><td>3</td>');
    expect(file('courses/north-carolina.html')).not.toContain('par 3');
  });

  it('puts every page in the sitemap with absolute URLs, and robots.txt points at it', () => {
    const sitemap = file('sitemap.xml');
    expect(sitemap).toContain('<loc>https://example.test/Discores/courses/finland.html</loc>');
    expect(sitemap).toContain('<loc>https://example.test/Discores/courses/c/maple-hill-11111111.html</loc>');
    expect(file('robots.txt')).toContain('Sitemap: https://example.test/Discores/sitemap.xml');
  });

  it('adds store links only when they are configured', () => {
    expect(file('courses/index.html')).not.toContain('App Store');
    const withLinks = buildCourseSite(courses, { ...config, appStoreUrl: 'https://apps.apple.com/app/id1' });
    expect(withLinks.files.find((f) => f.path === 'courses/index.html').content).toContain('https://apps.apple.com/app/id1');
    expect(withLinks.files.find((f) => f.path === 'courses/index.html').content).toContain('ct=web-courses');
  });
});

describe('region page content', () => {
  const many = [
    c('1', 'Lou A', 'Louisville, KY'), c('2', 'Lou B', 'Louisville, KY'), c('3', 'Lou C', 'Louisville, KY'),
    c('4', 'Lex A', 'Lexington, KY'), c('5', 'Fort A', 'Frankfort, KY'), c('6', 'Bowl A', 'Bowling Green, KY'),
    c('7', 'Lone', 'KY'), c('8', 'Tex A', 'Austin, TX'), c('9', 'Tex B', 'Austin, TX'), c('10', 'Tex C', 'Dallas, TX'), c('11', 'Kuusi', 'Espoo, FI'),
    c('12', 'Mich A', 'Detroit, MI'), c('13', 'Mich B', 'Detroit, MI'), c('14', 'Mich C', 'Lansing, MI'), c('15', 'Mich D', 'Flint, MI'),
  ];
  const site = buildCourseSite(many, config);
  const page = (p) => site.files.find((f) => f.path === p).content;
  const ld = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

  it('states only facts the list holds: the count, the cities and the leading city', () => {
    const ky = page('courses/kentucky.html');
    expect(ky).toContain('7 courses listed in Kentucky, in 4 cities. Most are in Louisville (3).');
    // No leader to name when two cities tie, and "Other" (no city) is not counted as a city.
    expect(page('courses/michigan.html')).toContain('4 courses listed in Michigan, in 3 cities. Most are in Detroit (2).');
    expect(page('courses/finland.html')).toContain('1 course listed in Finland.');
    const tie = buildCourseSite([c('1', 'A', 'Austin, TX'), c('2', 'B', 'Austin, TX'), c('3', 'C', 'Dallas, TX'), c('4', 'D', 'Dallas, TX')], config);
    expect(tie.files.find((f) => f.path === 'courses/texas.html').content).toContain('4 courses listed in Texas, in 2 cities.');
    expect(tie.files.find((f) => f.path === 'courses/texas.html').content).not.toContain('Most are in');
  });

  it('adds a jump list for a place with four or more cities, with matching ids, and not for a small one', () => {
    const ky = page('courses/kentucky.html');
    expect(ky).toContain('Jump to: <a href="#city-bowling-green">Bowling Green</a>');
    expect(ky).toContain('<h2 id="city-louisville">Louisville</h2>');
    for (const [, id] of ky.matchAll(/href="#(city-[^"]+)"/g)) expect(ky).toContain(`id="${id}"`);
    expect(page('courses/texas.html')).not.toContain('Jump to:');
  });

  it('links to the biggest other places and back to the index, without linking to itself', () => {
    const ky = page('courses/kentucky.html');
    expect(ky).toContain('<h2>Disc golf courses in other places</h2>');
    expect(ky).toContain('<a href="texas.html">Texas</a> (3)');
    expect(ky).toContain('<a href="index.html">All places</a>');
    const more = ky.slice(ky.indexOf('other places'));
    expect(more).not.toContain('href="kentucky.html"');
  });

  it('describes the page and its courses to search engines with a breadcrumb and a place for each course', () => {
    const [crumbs, list] = ld(page('courses/kentucky.html'))[0];
    expect(crumbs['@type']).toBe('BreadcrumbList');
    expect(crumbs.itemListElement.map((e) => e.name)).toEqual(['Discores', 'Courses', 'Kentucky']);
    expect(crumbs.itemListElement[2].item).toBe('https://example.test/Discores/courses/kentucky.html');
    expect(list['@type']).toBe('ItemList');
    const lou = list.itemListElement.find((e) => e.item.name === 'Lou A').item;
    expect(lou).toEqual({ '@type': 'Place', name: 'Lou A', address: { '@type': 'PostalAddress', addressLocality: 'Louisville', addressRegion: 'Kentucky', addressCountry: 'US' } });
    const fi = ld(page('courses/finland.html'))[0][1].itemListElement[0].item;
    expect(fi.address).toEqual({ '@type': 'PostalAddress', addressLocality: 'Espoo', addressCountry: 'Finland' });
  });

  it('puts the leading places on the index and keeps hostile names out of the markup', () => {
    expect(page('courses/index.html')).toContain('The most are in Kentucky (7), Michigan (4) and Texas (3).');
    const bad = buildCourseSite([c('1', '"><script>alert(1)</script>', 'Austin, TX')], config);
    const html = bad.files.find((f) => f.path === 'courses/texas.html').content;
    expect(html).not.toContain('<script>alert');
  });
});

describe('map links', () => {
  const region = { name: 'North Carolina' };

  it('search Google Maps and Apple Maps for the course name and town', () => {
    const links = mapLinks({ name: 'Maple Hill', area: 'Raleigh, NC', location: { lon: -78.6, lat: 35.8 } }, region);
    expect(links.google).toBe('https://www.google.com/maps/search/?api=1&query=Maple%20Hill%20disc%20golf%20Raleigh%2C%20NC');
    expect(links.apple).toBe('https://maps.apple.com/?q=Maple%20Hill%20disc%20golf%20Raleigh%2C%20NC');
  });

  it('do not repeat "disc golf" when the name already says it', () => {
    expect(mapLinks({ name: 'A.J. Jolly Disc Golf Course', area: 'Alexandria, KY' }, region).google).toContain('query=A.J.%20Jolly%20Disc%20Golf%20Course%20Alexandria%2C%20KY');
    expect(mapLinks({ name: 'Riney B Disk Golf', area: 'X, KY' }, region).google).not.toContain('disc%20golf');
    expect(mapLinks({ name: 'Cadiz Park DGC', area: 'X, KY' }, region).google).not.toContain('disc%20golf');
  });

  it('never use the rounded coordinates, fall back to the region when there is no town, and encode odd names', () => {
    const links = mapLinks({ name: 'A&B "Park" <x>', area: '', location: { lon: -78.6, lat: 35.8 } }, region);
    expect(links.google).not.toContain('35.8');
    expect(links.google).toContain('North%20Carolina');
    expect(links.google).toContain('A%26B%20%22Park%22%20%3Cx%3E');
  });

  it('are beside every course on a region page, with or without its own page, and escaped', () => {
    const site = buildCourseSite([
      { id: '11111111-aaaa', name: 'Maple Hill', area: 'Raleigh, NC', location: null, verifiedPars: [3, 4, 3] },
      { id: '22222222-bbbb', name: 'Oak "Run" & Co', area: 'Raleigh, NC', location: null, verifiedPars: null },
    ], config);
    const page = site.files.find((f) => f.path === 'courses/north-carolina.html').content;
    expect(page.match(/Google Maps<\/a> &middot; <a href="https:\/\/maps\.apple\.com/g)).toHaveLength(2);
    expect(page).toContain('rel="nofollow noopener"');
    expect(page).toContain('query=Oak%20%22Run%22%20%26%20Co%20disc%20golf%20Raleigh%2C%20NC');
    expect(page).not.toContain('href="https://www.google.com/maps/search/?api=1&query=Oak "');
    expect(page).toContain('&amp;query=');
  });
});

describe('parsePoint', () => {
  it('reads a Postgres point as longitude and latitude', () => {
    expect(parsePoint('(-78.64,35.78)')).toEqual({ lon: -78.64, lat: 35.78 });
    expect(parsePoint(null)).toBeNull();
    expect(parsePoint('nope')).toBeNull();
  });
});
