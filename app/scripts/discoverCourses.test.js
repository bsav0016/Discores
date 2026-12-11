const {
  problemWith, looksLikeDuplicate, normalizeName, metersBetween, extractCandidates, reviewCandidates, looksUnopened,
  expectedHouseNumber, geocodeHitIsTrustworthy, geocode, slugify, buildImportStatement, BLOCKED_SOURCE_HOSTS,
} = require('./discoverCourses');

const SOURCES = ['https://example-parks.gov/disc-golf', 'https://example-news.example/opened'];
// Far from the "Smith Park" fixture the duplicate-detection tests use below, so a plain good() is a genuinely new course
// by default; tests that want to exercise de-duplication override name/area/lat/lng to collide with it on purpose. lat/lng
// here stand in for a position geocode() already resolved - problemWith no longer looks at them at all, only `address`.
const good = (over = {}) => ({ name: 'Example Park Disc Golf Course', area: 'Example City, OH', address: '100 Main St', lat: 41.5, lng: -81.0, sources: SOURCES, ...over });

describe('problemWith', () => {
  it('passes a well-formed candidate, with or without an address', () => {
    expect(problemWith(good())).toBeNull();
    expect(problemWith(good({ address: null }))).toBeNull();
    expect(problemWith(good({ note: 'seen on the city parks page and a news story' }))).toBeNull();
  });

  it('requires a name and an area', () => {
    expect(problemWith(good({ name: '' }))).toMatch(/name/);
    expect(problemWith(good({ name: 'x'.repeat(81) }))).toMatch(/name/);
    expect(problemWith(good({ area: undefined }))).toMatch(/area/);
  });

  it('requires address to be text or null, at most 160 characters', () => {
    expect(problemWith(good({ address: '' }))).toMatch(/address/);
    expect(problemWith(good({ address: 'x'.repeat(161) }))).toMatch(/address/);
    expect(problemWith(good({ address: 42 }))).toMatch(/address/);
  });

  it('rejects a candidate whose own note admits it is not confirmed open yet', () => {
    expect(problemWith(good({ note: 'still under construction, opening is only planned for later this year' }))).toMatch(/not confirmed open/);
    expect(problemWith(good({ note: 'a 2023 article said it was under construction then; a human should check' }))).toMatch(/not confirmed open/);
    // "opened" alone, with no hedge, is not a false trigger
    expect(problemWith(good({ note: 'opened in 2022 per the city parks page' }))).toBeNull();
  });

  it('requires 2 to 5 distinct https sources', () => {
    expect(problemWith(good({ sources: [SOURCES[0]] }))).toMatch(/sources/);
    expect(problemWith(good({ sources: [] }))).toMatch(/sources/);
    expect(problemWith(good({ sources: [SOURCES[0], SOURCES[0]] }))).toMatch(/different/);
    expect(problemWith(good({ sources: Array(6).fill(SOURCES[0]).map((s, i) => s + '?' + i) }))).toMatch(/sources/);
    expect(problemWith(good({ sources: ['http://example.com/a', SOURCES[0]] }))).toMatch(/sources/);   // http, not https
  });

  it('refuses udisc.com and dgcoursereview.com as a source, whatever the case or subdomain', () => {
    for (const host of BLOCKED_SOURCE_HOSTS) {
      expect(problemWith(good({ sources: [`https://www.${host}/course/1`, SOURCES[0]] }))).toMatch(new RegExp(host));
      expect(problemWith(good({ sources: [`https://${host.toUpperCase()}/x`, SOURCES[0]] }))).toMatch(new RegExp(host));
    }
  });

  it('refuses a candidate that is not an object, or whose note is not text', () => {
    expect(problemWith(null)).toMatch(/object/);
    expect(problemWith('nope')).toMatch(/object/);
    expect(problemWith(good({ note: 42 }))).toMatch(/note/);
  });

  it('accepts a long note - it is explanatory metadata, not a trust signal', () => {
    expect(problemWith(good({ note: 'x'.repeat(301) }))).toBeNull();
  });
});

describe('normalizeName', () => {
  it('treats the common generic suffixes as the same course name', () => {
    expect(normalizeName('Smith Park DGC')).toBe(normalizeName('Smith Park Disc Golf Course'));
    expect(normalizeName('Smith Park Disc Golf')).toBe(normalizeName('Smith Park Disc Golf Park'));
  });

  it('ignores punctuation and case', () => {
    expect(normalizeName("O'Brien Park, DGC")).toBe(normalizeName('OBrien Park'));
  });

  it('two genuinely different names stay different', () => {
    expect(normalizeName('Smith Park Disc Golf Course')).not.toBe(normalizeName('Jones Park Disc Golf Course'));
  });
});

describe('metersBetween', () => {
  it('is zero for the same point and grows with real distance', () => {
    const p = { lat: 40.0, lng: -83.0 };
    expect(metersBetween(p, p)).toBe(0);
    // roughly 1 degree of latitude is about 111 km
    expect(metersBetween(p, { lat: 41.0, lng: -83.0 })).toBeGreaterThan(100000);
    expect(metersBetween(p, { lat: 41.0, lng: -83.0 })).toBeLessThan(112000);
  });
});

describe('looksLikeDuplicate', () => {
  const live = [{ name: 'Smith Park Disc Golf Course', area: 'Example City, OH', lat: 40.1, lng: -83.2 }];

  it('catches a near-identical point regardless of name', () => {
    expect(looksLikeDuplicate(good({ name: 'Totally Different Name', lat: 40.1001, lng: -83.2001 }), live)).toBe(true);
  });

  it('catches the same name within 5 km even if the point drifted', () => {
    expect(looksLikeDuplicate(good({ name: 'Smith Park DGC', lat: 40.13, lng: -83.2 }), live)).toBe(true);
  });

  it('a different name far away is not a duplicate', () => {
    expect(looksLikeDuplicate(good({ name: 'Jones Field Disc Golf', lat: 42.0, lng: -83.2 }), live)).toBe(false);
  });

  it('with no position on either side, falls back to name and area', () => {
    const noPos = [{ name: 'Smith Park Disc Golf Course', area: 'Example City, OH', lat: null, lng: null }];
    expect(looksLikeDuplicate(good({ name: 'Smith Park DGC', lat: null, lng: null }), noPos)).toBe(true);
    expect(looksLikeDuplicate(good({ name: 'Smith Park DGC', area: 'Other City, OH', lat: null, lng: null }), noPos)).toBe(false);
  });

  it('an empty live list never matches', () => {
    expect(looksLikeDuplicate(good(), [])).toBe(false);
  });
});

describe('looksUnopened', () => {
  it('catches the Middle Park (Mansfield, OH) case that slipped through on 2026-12-10', () => {
    expect(looksUnopened({ name: 'Middle Park Disc Golf', note: 'still under construction, opening planned for late May or June 2026; I did not confirm it has opened' })).toBe(true);
  });

  it('a normal, already-open course note is unaffected', () => {
    expect(looksUnopened({ name: 'Example Park Disc Golf Course', note: 'opened in 2022 per the city parks page and a local news story' })).toBe(false);
  });
});

describe('expectedHouseNumber', () => {
  it('reads the leading number off a street address', () => {
    expect(expectedHouseNumber('98 Greenridge Rd')).toBe('98');
    expect(expectedHouseNumber('4310 Lyell Rd')).toBe('4310');
  });

  it('is null for a named place with no street number, or no address at all', () => {
    expect(expectedHouseNumber('Independence Park')).toBeNull();
    expect(expectedHouseNumber(null)).toBeNull();
    expect(expectedHouseNumber(undefined)).toBeNull();
  });
});

describe('geocodeHitIsTrustworthy', () => {
  const candidate = { name: 'Donner Park Disc Golf Course' };

  it('trusts an exact house-number match', () => {
    const hit = { display_name: 'Some Road, Some City', address: { house_number: '98' } };
    expect(geocodeHitIsTrustworthy(candidate, hit, '98')).toBe(true);
  });

  it('trusts a hit whose own name contains the candidate name', () => {
    const hit = { display_name: 'Donner Park, Columbus, Bartholomew County, Indiana, United States' };
    expect(geocodeHitIsTrustworthy(candidate, hit, null)).toBe(true);
  });

  it('rejects a bare street with no matching number and no name match - the shape of every false positive caught by hand', () => {
    const hit = { display_name: 'Old State Road 231, Huntingburg, Dubois County, Indiana' };
    expect(geocodeHitIsTrustworthy(candidate, hit, '4157')).toBe(false);
  });

  it('rejects a differently-named business at the same house number (the Benton City / "Smart Storage" case)', () => {
    const hit = { display_name: 'Smart Storage, 1405, Dale Avenue, Benton City, Washington', address: { house_number: '1405' }, class: 'shop' };
    expect(geocodeHitIsTrustworthy({ name: 'Benton City Disc Golf Course', area: 'Benton City, WA' }, hit, '1405')).toBe(false);
  });

  it('still trusts an exact house-number match with no named business at all - a plain address point', () => {
    const hit = { display_name: '1405, Dale Avenue, Benton City, Washington', address: { house_number: '1405' } };
    expect(geocodeHitIsTrustworthy({ name: 'Benton City Disc Golf Course', area: 'Benton City, WA' }, hit, '1405')).toBe(true);
  });

  it('a course literally named after its own town does not trust a bare name match - no real signal', () => {
    const hit = { display_name: 'Some Unrelated Place, Benton City, Washington' };
    expect(geocodeHitIsTrustworthy({ name: 'Benton City Disc Golf Course', area: 'Benton City, WA' }, hit, null)).toBe(false);
  });

  it('rejects no hit at all', () => {
    expect(geocodeHitIsTrustworthy(candidate, null, null)).toBe(false);
  });
});

describe('geocode', () => {
  const candidate = { name: 'Donner Park Disc Golf Course', area: 'Columbus, IN', address: '405 3rd St' };

  function fetchReturning(hit) {
    return async () => ({ text: async () => JSON.stringify(hit ? [hit] : []) });
  }

  it('trusts and uses the address geocode when it matches the house number', async () => {
    const hit = { lat: '39.2', lon: '-85.9', display_name: '405, 3rd Street, Columbus, Indiana', address: { house_number: '405' } };
    const result = await geocode(candidate, { fetchImpl: fetchReturning(hit), sleepImpl: async () => {} });
    expect(result).toEqual({ lat: 39.2, lng: -85.9 });
  });

  it('falls back to a named-place search when the address does not resolve trustworthily, then trusts a name match', async () => {
    let call = 0;
    const fetchImpl = async () => {
      call += 1;
      // first call (address): a bare street, no number - not trustworthy; second call (name): the park itself
      const hit = call === 1
        ? { lat: '0', lon: '0', display_name: '3rd Street, Columbus, Indiana' }
        : { lat: '39.2178699', lon: '-85.917227', display_name: 'Donner Park, Columbus, Bartholomew County, Indiana' };
      return { text: async () => JSON.stringify([hit]) };
    };
    const result = await geocode(candidate, { fetchImpl, sleepImpl: async () => {} });
    expect(result).toEqual({ lat: 39.2178699, lng: -85.917227 });
  });

  it('returns null, null when nothing trustworthy is found at all - never a guess', async () => {
    const result = await geocode(candidate, { fetchImpl: fetchReturning(null), sleepImpl: async () => {} });
    expect(result).toEqual({ lat: null, lng: null });
  });

  it('sleeps after every network call it makes, respecting Nominatim rate limits', async () => {
    const delays = [];
    await geocode(candidate, { fetchImpl: fetchReturning(null), sleepImpl: async (ms) => delays.push(ms) });
    expect(delays.length).toBeGreaterThanOrEqual(2);   // one address attempt, one name-fallback attempt
    expect(delays.every((ms) => ms > 0)).toBe(true);
  });
});

describe('slugify', () => {
  it('matches the convention every hand-built batch this session used', () => {
    expect(slugify('Donner Park Disc Golf Course', 'Columbus, IN')).toBe('ai-search-v2:donner-park-disc-golf-course-columbus-in');
  });

  it('collapses punctuation and leading/trailing hyphens', () => {
    expect(slugify("O'Brien's Park!", 'Example City, OH')).toBe('ai-search-v2:o-brien-s-park-example-city-oh');
  });

  it('accepts a different id prefix', () => {
    expect(slugify('X', 'Y, OH', 'ai-search-deep')).toBe('ai-search-deep:x-y-oh');
  });
});

describe('buildImportStatement', () => {
  it('builds one import_overture_courses call carrying every item as JSON', () => {
    const sql = buildImportStatement([good({ lat: 41.5, lng: -81.0, holes: 18 })]);
    expect(sql).toMatch(/^select public\.import_overture_courses\(\$aidiscovery\w{8}\$.*\$aidiscovery\w{8}\$::jsonb\);$/);
    expect(sql).toContain('"overture_id":"ai-search-v2:example-park-disc-golf-course-example-city-oh"');
    expect(sql).toContain('"lat":41.5');
    expect(sql).toContain('"holes":18');
  });

  it('defaults a missing position or hole count to null rather than omitting the field', () => {
    const sql = buildImportStatement([good({ lat: null, lng: null, holes: undefined })]);
    expect(sql).toContain('"lat":null');
    expect(sql).toContain('"lng":null');
    expect(sql).toContain('"holes":null');
  });

  it('uses a different random dollar-quote tag each call, so two statements never collide if concatenated', () => {
    const a = buildImportStatement([good()]);
    const b = buildImportStatement([good()]);
    expect(a.match(/\$(aidiscovery\w{8})\$/)[1]).not.toBe(b.match(/\$(aidiscovery\w{8})\$/)[1]);
  });
});

describe('extractCandidates', () => {
  it('reads the last fenced json block', () => {
    const text = 'Here is my answer:\n```json\n[{"name":"A"}]\n```\nDone.';
    expect(extractCandidates(text)).toEqual([{ name: 'A' }]);
  });

  it('falls back to the outermost [ ... ] with no fence', () => {
    expect(extractCandidates('stuff [1,2,3] more stuff')).toEqual([1, 2, 3]);
  });

  it('an explicit empty list is fine', () => {
    expect(extractCandidates('```json\n[]\n```')).toEqual([]);
  });

  it('throws on an answer with nothing to read', () => {
    expect(() => extractCandidates('no list here')).toThrow(/no list/i);
    expect(() => extractCandidates('```json\n{not a list}\n```')).toThrow();
  });
});

describe('reviewCandidates', () => {
  const live = [{ name: 'Smith Park Disc Golf Course', area: 'Example City, OH', lat: 40.1, lng: -83.2 }];

  it('proposes a good, new candidate', () => {
    const { proposed, dropped } = reviewCandidates([good()], live);
    expect(proposed).toHaveLength(1);
    expect(dropped).toHaveLength(0);
  });

  it('trims an overlong note instead of dropping an otherwise good candidate', () => {
    const { proposed, dropped } = reviewCandidates([good({ note: 'x'.repeat(400) })], live);
    expect(dropped).toHaveLength(0);
    expect(proposed[0].note.length).toBeLessThanOrEqual(300);
    expect(proposed[0].note.endsWith('...')).toBe(true);
  });

  it('drops a malformed candidate with a reason, but keeps checking the rest', () => {
    const { proposed, dropped } = reviewCandidates([good({ sources: [SOURCES[0]] }), good({ name: 'Second Course' })], live);
    expect(proposed.map((p) => p.name)).toEqual(['Second Course']);
    expect(dropped).toHaveLength(1);
    expect(dropped[0].problem).toMatch(/sources/);
  });

  it('drops a likely duplicate of a live course', () => {
    const { proposed, dropped } = reviewCandidates([good({ name: 'Smith Park DGC', lat: null, lng: null })], live);
    expect(proposed).toHaveLength(0);
    expect(dropped[0].problem).toMatch(/already in the database/);
  });

  it('drops a second candidate repeating the same name and area within one answer', () => {
    const { proposed, dropped } = reviewCandidates([good(), good()], []);
    expect(proposed).toHaveLength(1);
    expect(dropped[0].problem).toMatch(/second candidate/);
  });

  it('throws when the answer is not even a list', () => {
    expect(() => reviewCandidates({ not: 'a list' }, live)).toThrow(/must be a list/);
  });
});
