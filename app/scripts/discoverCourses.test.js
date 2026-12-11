const { problemWith, looksLikeDuplicate, normalizeName, metersBetween, extractCandidates, reviewCandidates, BLOCKED_SOURCE_HOSTS } = require('./discoverCourses');

const SOURCES = ['https://example-parks.gov/disc-golf', 'https://example-news.example/opened'];
// Far from the "Smith Park" fixture the duplicate-detection tests use below, so a plain good() is a genuinely new course
// by default; tests that want to exercise de-duplication override name/area/lat/lng to collide with it on purpose.
const good = (over = {}) => ({ name: 'Example Park Disc Golf Course', area: 'Example City, OH', lat: 41.5, lng: -81.0, sources: SOURCES, ...over });

describe('problemWith', () => {
  it('passes a well-formed candidate, with or without a position', () => {
    expect(problemWith(good())).toBeNull();
    expect(problemWith(good({ lat: null, lng: null }))).toBeNull();
    expect(problemWith(good({ note: 'seen on the city parks page and a news story' }))).toBeNull();
  });

  it('requires a name and an area', () => {
    expect(problemWith(good({ name: '' }))).toMatch(/name/);
    expect(problemWith(good({ name: 'x'.repeat(81) }))).toMatch(/name/);
    expect(problemWith(good({ area: undefined }))).toMatch(/area/);
  });

  it('requires lat/lng to be real coordinates or null, never one without the other being a number', () => {
    expect(problemWith(good({ lat: 200 }))).toMatch(/lat/);
    expect(problemWith(good({ lng: -200 }))).toMatch(/lng/);
    expect(problemWith(good({ lat: 'north' }))).toMatch(/lat/);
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
