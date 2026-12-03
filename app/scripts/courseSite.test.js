const { slug, splitArea, regionFor, groupCourses, buildCourseSite, mapLinks, pagePars, hasPage, nearestCourses, milesBetween } = require('./courseSite');
const { parsePoint, loadResearch } = require('./build-courses');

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
      'courses/approve.html', 'courses/c/maple-hill-11111111.html', 'courses/finland.html', 'courses/index.html', 'courses/map-data.json', 'courses/map.html',
      'courses/north-carolina.html', 'courses/pin.html', 'courses/stats.json', 'robots.txt', 'sitemap.xml',
    ]);
    expect(site).toMatchObject({ regions: 2, courses: 3, coursePages: 1 });
  });

  it('lists courses on the region page, linking only the ones with a page, and escapes names', () => {
    const page = file('courses/north-carolina.html');
    expect(page).toContain('<a href="c/maple-hill-11111111.html">Maple Hill</a>');
    expect(page).toContain('<li data-n="oak run &lt;script&gt; raleigh">Oak Run &lt;script&gt; <span class="maps" data-course="');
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

describe('home page numbers and shared header', () => {
  const courses = [
    c('11111111-aaaa', 'Maple Hill', 'Raleigh, NC', { verifiedPars: [3, 4, 3] }),
    c('33333333-cccc', 'Kuusi', 'Espoo, FI', { research: { website: { url: 'https://kuusi.example/' }, map: { url: 'https://kuusi.example/map.pdf' } } }),
    c('44444444-dddd', 'Lakeside', 'Banff, AB'),
  ];
  const site = buildCourseSite(courses, config);
  const file = (p) => site.files.find((f) => f.path === p)?.content;

  it('writes stats.json with the totals, what the data holds and the count per place', () => {
    const stats = JSON.parse(file('courses/stats.json'));
    expect(stats).toMatchObject({ courses: 3, countries: 3, website: 1, map: 1, pars: 1 });
    expect(stats.places).toMatchObject({ 'north-carolina': 1, finland: 1, alberta: 1, canada: 1 });
    expect(stats.places.australia).toBeUndefined();
  });

  it('gives every course page the same header and footer, with the home page as the way back', () => {
    const region = file('courses/finland.html');
    expect(region).toContain('<a class="brand" href="../index.html">');
    expect(region).toContain('<a href="../courses/map.html">Map</a>');
    expect(region).toContain('<a class="btn small" href="../index.html#app">Get the app</a>');
    expect(region).toContain('<footer class="site-footer">');
    expect(file('courses/c/maple-hill-11111111.html')).toContain('<a class="brand" href="../../index.html">');
  });

  it('gives each group on the index an id the home page can link to', () => {
    expect(file('courses/index.html')).toContain('<h2 id="canada">Canada</h2>');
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
    expect(ky).toContain('Jump to: <a href="#city-bowling-green" data-for="city-bowling-green">Bowling Green</a>');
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

describe('researched course details', () => {
  const found = {
    website: { url: 'https://maple.example/', sources: ['https://maple.example/'], authoritative: true },
    map: { url: 'https://maple.example/map.pdf', sources: ['https://maple.example/'], authoritative: true },
    pars: { pars: [3, 4, 3], sources: ['https://maple.example/card', 'https://other.example/maple'], authoritative: true },
  };
  const course = (over = {}) => c('11111111-aaaa', 'Maple Hill', 'Raleigh, NC', { research: found, ...over });
  const build = (list) => buildCourseSite(list, config);
  const file = (site, p) => site.files.find((f) => f.path === p)?.content;

  it('puts a course website and course map before the map searches in the region list', () => {
    const page = file(build([course({ research: { website: found.website, map: found.map } })]), 'courses/north-carolina.html');
    expect(page).toContain('<a href="https://maple.example/" rel="nofollow noopener">Website</a> &middot; <a href="https://maple.example/map.pdf" rel="nofollow noopener">Course map</a> &middot; <a href="https://www.google.com');
    // A website alone is enough for a course page (see 'course pages for courses with data').
    expect(build([course({ research: { website: found.website } })]).coursePages).toBe(1);
  });

  it('gives a course its own page when researched pars exist, saying where they came from and that players have not confirmed them', () => {
    const site = build([course()]);
    expect(site.coursePages).toBe(1);
    const page = file(site, 'courses/c/maple-hill-11111111.html');
    expect(page).toContain('3 holes');
    expect(page).toContain('par 10');
    expect(page).toContain('<td>3</td><td>4</td><td>3</td>');
    expect(page).toContain('Pars as listed by <a href="https://maple.example/card" rel="nofollow noopener">maple.example</a>, <a href="https://other.example/maple"');
    expect(page).toContain('not yet confirmed by players');
    expect(page).not.toContain('Pars confirmed by players in the Discores app');
    expect(page).toContain('as listed by maple.example. Not yet confirmed by players.');
    expect(file(site, 'courses/north-carolina.html')).toContain('<a href="c/maple-hill-11111111.html">Maple Hill</a>');
  });

  it('describes the course page to search engines with its address and website', () => {
    const html = file(build([course()]), 'courses/c/maple-hill-11111111.html');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])[0];
    expect(ld).toMatchObject({ '@type': 'Place', name: 'Maple Hill', url: 'https://maple.example/' });
    expect(ld.address).toMatchObject({ addressLocality: 'Raleigh', addressRegion: 'North Carolina', addressCountry: 'US' });
  });

  it('prefers the pars players confirmed over researched ones, and never calls researched pars confirmed', () => {
    const both = course({ verifiedPars: [4, 4, 4, 4] });
    expect(pagePars(both)).toEqual({ pars: [4, 4, 4, 4], confirmed: true, sources: [] });
    const page = file(build([both]), 'courses/c/maple-hill-11111111.html');
    expect(page).toContain('4 holes');
    expect(page).toContain('Pars confirmed by players in the Discores app.');
    expect(page).not.toContain('Pars as listed by');
    expect(pagePars(course())).toMatchObject({ confirmed: false });
  });

  it('shows researched pars only with at least one safe source link', () => {
    expect(pagePars(course({ research: { pars: { pars: [3, 3], sources: [] } } }))).toBeNull();
    expect(pagePars(course({ research: { pars: { pars: [3, 3], sources: ['javascript:alert(1)', 'http://plain.example/'] } } }))).toBeNull();
    expect(pagePars(course({ research: { pars: { pars: [], sources: ['https://a.example/'] } } }))).toBeNull();
  });

  it('keeps unsafe or odd links out of the markup', () => {
    const bad = course({ research: {
      website: { url: 'javascript:alert(1)' }, map: { url: 'https://x.example/"><script>alert(1)</script>' },
      pars: { pars: [3, 3], sources: ['https://s.example/a"onmouseover="x'] },
    } });
    const site = build([bad]);
    const html = [...site.files.filter((f) => f.path.endsWith('.html'))].map((f) => f.content).join('\n');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('"onmouseover=');
  });

  it('a course with nothing researched is unchanged', () => {
    const site = build([c('1', 'Plain', 'Raleigh, NC')]);
    expect(site.coursePages).toBe(0);
    expect(file(site, 'courses/north-carolina.html')).toContain('<li data-n="plain raleigh">Plain <span class="maps" data-course="1" data-have=""><a href="https://www.google.com');
  });
});

describe('course pages for courses with data', () => {
  const site = (list) => buildCourseSite(list, config);
  const file = (st, p) => st.files.find((f) => f.path === p)?.content;
  const web = { website: { url: 'https://kuusi.example/', sources: ['https://kuusi.example/'], authoritative: true } };
  const here = { lon: -78.6, lat: 35.8 };
  const list = [
    c('11111111-aaaa', 'Maple Hill', 'Raleigh, NC', { exact: here, research: web }),
    c('22222222-bbbb', 'Oak Run', 'Raleigh, NC', { exact: { lon: -78.65, lat: 35.85 }, research: { map: { url: 'https://oak.example/map.pdf', sources: ['https://oak.example/'], authoritative: false } } }),
    c('33333333-cccc', 'Plain Park', 'Raleigh, NC', { exact: { lon: -78.61, lat: 35.81 } }),
    c('44444444-dddd', 'Far Away', 'Seattle, WA', { exact: { lon: -122.3, lat: 47.6 }, research: web }),
  ];
  const st = site(list);

  it('gives a page to a course with a website, a map or pars, and none to one with only a position', () => {
    expect(hasPage(list[0])).toBe(true);
    expect(hasPage(list[1])).toBe(true);
    expect(hasPage(list[2])).toBe(false);
    expect(st.coursePages).toBe(3);
    expect(file(st, 'courses/c/plain-park-33333333.html')).toBeUndefined();
  });

  it('says what is known, where it came from, and that nothing was checked by hand', () => {
    const page = file(st, 'courses/c/maple-hill-11111111.html');
    expect(page).toContain('<strong>Website:</strong> <a href="https://kuusi.example/" rel="nofollow noopener">kuusi.example</a>');
    expect(page).toContain("From the course's own, its park's or its club's page (kuusi.example).");
    expect(page).toContain('not checked by hand');
    expect(page).not.toContain('<h2>Pars</h2>');
    expect(file(st, 'courses/c/oak-run-22222222.html')).toContain('a page about the course rather than the course');
  });

  it('gives directions to the public position and a link to see it on the map', () => {
    const page = file(st, 'courses/c/maple-hill-11111111.html');
    expect(page).toContain('https://www.google.com/maps/dir/?api=1&amp;destination=35.8,-78.6');
    expect(page).toContain('https://maps.apple.com/?daddr=35.8,-78.6');
    expect(page).toContain('href="../map.html?lat=35.8&amp;lon=-78.6"');
  });

  it('lists nearby courses by distance, linking only those with a page, and leaves out far ones', () => {
    const page = file(st, 'courses/c/maple-hill-11111111.html');
    expect(page).toContain('<h2>Other courses nearby</h2>');
    expect(page).toContain('<a href="oak-run-22222222.html">Oak Run</a>');
    expect(page).toMatch(/<li>Plain Park /);
    expect(page).not.toContain('Far Away');
    expect(page.indexOf('Plain Park')).toBeLessThan(page.indexOf('Oak Run'));
  });

  it('has a breadcrumb, a Place with its position, and a course-specific app prompt', () => {
    const page = file(st, 'courses/c/maple-hill-11111111.html');
    const ld = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])[0];
    expect(ld.geo).toEqual({ '@type': 'GeoCoordinates', latitude: 35.8, longitude: -78.6 });
    expect(page).toContain('"@type":"BreadcrumbList"');
    expect(page).toContain('Playing Maple Hill? Keep score with Discores.');
    expect(file(st, 'sitemap.xml')).toContain('courses/c/maple-hill-11111111.html');
  });

  it('measures distance and picks the nearest', () => {
    expect(milesBetween(here, here)).toBe(0);
    expect(Math.round(milesBetween({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }))).toBe(69);
    const near = nearestCourses(list[0], here, list, 1);
    expect(near).toHaveLength(1);
    expect(near[0].name).toBe('Plain Park');
  });
});

describe('the filter on a region page', () => {
  const many = Array.from({ length: 9 }, (_, i) => c(String(i + 1), 'Course ' + (i + 1), i < 5 ? 'Austin, TX' : 'Dallas, TX', i === 0 ? { verifiedPars: [3, 3, 3] } : {}));
  const page = (list, p = 'courses/texas.html') => buildCourseSite(list, config).files.find((f) => f.path === p).content;

  it('adds a search box and the three filters to a place with eight or more courses, hidden until the script runs', () => {
    const html = page(many);
    expect(html).toContain('<div class="filters" id="filters" hidden>');
    expect(html).toContain('placeholder="Search 9 courses in Texas"');
    for (const id of ['rq', 'rw', 'rm', 'rp']) expect(html).toContain('id="' + id + '"');
    expect(html).toContain('window.dcRefilter = apply');
  });

  it('marks each course with what the box matches and whether it has pars, and wraps each city', () => {
    const html = page(many);
    expect(html).toContain('<li data-n="course 1 austin" data-pars>');
    expect(html).toContain('<li data-n="course 2 austin">');
    expect(html).toContain('<div class="city" data-city="city-austin">');
    expect(html).toContain('<h2 id="city-austin">Austin</h2>');
  });

  it('leaves a small place without the filter, and keeps every course in the page for search engines', () => {
    expect(page(many.slice(0, 3))).not.toContain('id="filters"');
    const html = page(many);
    for (let i = 1; i <= 9; i++) expect(html).toContain('Course ' + i);
  });

  it('lets the live links refresh the filter after they add a link', () => {
    const live = buildCourseSite(many, { ...config, supabaseUrl: 'https://db.example', supabaseKey: 'anon' }).files.find((f) => f.path === 'courses/texas.html').content;
    expect(live).toContain('window.dcRefilter');
    expect(live).toContain("span.setAttribute('data-have'");
  });
});

describe('getting the app from a course page', () => {
  const withStores = { ...config, appStoreUrl: 'https://apps.apple.com/us/app/discores/id6820334635', playStoreUrl: 'https://play.google.com/store/apps/details?id=com.discores.app' };
  const site = buildCourseSite([c('11111111-aaaa-bbbb', 'Maple Hill', 'Raleigh, NC', { verifiedPars: [3, 4, 3] })], withStores);
  const file = (p) => site.files.find((f) => f.path === p).content;

  it('shows both stores as buttons, tagged for the course pages', () => {
    const page = file('courses/c/maple-hill-11111111.html');
    expect(page).toContain('<div class="getbtns"><a class="btn small" href="https://apps.apple.com/');
    expect(page).toContain('ct=web-courses');
    expect(page).toContain('>Google Play</a></div>');
    expect(file('courses/north-carolina.html')).toContain('class="getbtns"');
  });

  it('asks iPhone Safari to offer the app, and to open this course in it', () => {
    expect(file('courses/c/maple-hill-11111111.html')).toContain('<meta name="apple-itunes-app" content="app-id=6820334635, app-argument=discores://course/11111111-aaaa-bbbb">');
    expect(file('courses/north-carolina.html')).toContain('<meta name="apple-itunes-app" content="app-id=6820334635">');
  });
});

describe('loadResearch', () => {
  const settings = { url: 'https://db.example', key: 'anon' };
  const answer = (rows, ok = true, status = 200) => ({ ok, status, json: async () => rows });
  afterEach(() => jest.restoreAllMocks());

  it('asks only for accepted rows and groups them by course and kind', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(answer([
      { course_id: 'a', kind: 'website', url: 'https://a.example/', pars: null, source_urls: ['https://a.example/'], authoritative: true },
      { course_id: 'a', kind: 'pars', url: null, pars: [3, 4], source_urls: ['https://a.example/card'], authoritative: true },
      { course_id: 'b', kind: 'map', url: 'https://b.example/map', pars: null, source_urls: ['https://x.example/', 'https://y.example/'], authoritative: false },
      { course_id: 'b', kind: 'other', url: 'https://b.example/', pars: null, source_urls: ['https://x.example/'], authoritative: true },
    ]));
    const research = await loadResearch(settings);
    expect(fetchMock.mock.calls[0][0]).toContain('/rest/v1/course_research?');
    expect(fetchMock.mock.calls[0][0]).toContain('status=eq.accepted');
    expect(research.get('a')).toEqual({
      website: { url: 'https://a.example/', sources: ['https://a.example/'], authoritative: true },
      pars: { pars: [3, 4], sources: ['https://a.example/card'], authoritative: true },
    });
    expect(research.get('b')).toEqual({ map: { url: 'https://b.example/map', sources: ['https://x.example/', 'https://y.example/'], authoritative: false } });
  });

  it('builds without research when the table is missing or cannot be read, instead of failing the build', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(global, 'fetch').mockResolvedValue(answer({}, false, 404));
    expect((await loadResearch(settings)).size).toBe(0);
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
    expect((await loadResearch(settings)).size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('live links', () => {
  const file = (site, p) => site.files.find((f) => f.path === p)?.content;
  const courses = [c('1', 'Maple Hill', 'Raleigh, NC', { verifiedPars: [3, 4, 3] }), c('2', 'Oak Run', 'Raleigh, NC')];
  const live = { ...config, supabaseUrl: 'https://project.example/', supabaseKey: 'public-anon-key' };

  it('tags each list entry with its course and the links already built in', () => {
    const site = buildCourseSite([{ ...c('7', 'Linked', 'Raleigh, NC'), research: { website: { url: 'https://a.example/' } } }], live);
    expect(file(site, 'courses/north-carolina.html')).toContain('class="maps" data-course="7" data-have="website"');
  });

  it('adds a script that reads the public rows for courses missing a link, on region and course pages', () => {
    const page = file(buildCourseSite(courses, live), 'courses/north-carolina.html');
    expect(page).toContain('<script>\n(function () {');
    expect(page).toContain('"url":"https://project.example"');
    expect(page).toContain('/rest/v1/course_research?select=course_id,kind,url&status=eq.accepted&kind=in.(website,map)&course_id=in.(');
    const withPars = buildCourseSite(courses, live);
    expect(withPars.files.find((f) => f.path.startsWith('courses/c/')).content).toContain('<script>\n(function () {');
  });

  it('adds nothing without the database address and key, and keeps the script from closing early', () => {
    expect(file(buildCourseSite(courses, config), 'courses/north-carolina.html')).not.toContain('course_research?select');
    const tricky = buildCourseSite(courses, { ...live, supabaseKey: 'k</script><b>' });
    expect(file(tricky, 'courses/north-carolina.html')).not.toContain('k</script>');
  });
});

describe('parsePoint', () => {
  it('reads a Postgres point as longitude and latitude', () => {
    expect(parsePoint('(-78.64,35.78)')).toEqual({ lon: -78.64, lat: 35.78 });
    expect(parsePoint(null)).toBeNull();
    expect(parsePoint('nope')).toBeNull();
  });
});
