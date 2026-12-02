const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verifyLinks, linkProblem, upgradeLinks, problemWith, checkFindings, extractFindings, readKey, publicSettings, nextCourses, submitFindings } = require('./courseResearch');

const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const ID2 = '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const website = (over = {}) => ({ course_id: ID, kind: 'website', url: 'https://maple.example/', source_urls: ['https://maple.example/'], authoritative: true, ...over });
const pars = (over = {}) => ({ course_id: ID, kind: 'pars', pars: [3, 4, 3], source_urls: ['https://maple.example/card'], authoritative: true, ...over });

describe('problemWith', () => {
  it('passes good findings', () => {
    expect(problemWith(website())).toBeNull();
    expect(problemWith(pars())).toBeNull();
    expect(problemWith(website({ authoritative: undefined, note: 'from the park page' }))).toBeNull();
  });

  it('refuses what the database refuses', () => {
    expect(problemWith(null)).toMatch(/object/);
    expect(problemWith(website({ course_id: 'nope' }))).toMatch(/course id/);
    expect(problemWith(website({ kind: 'photo' }))).toMatch(/kind/);
    expect(problemWith(website({ url: 'http://insecure.example/' }))).toMatch(/https/);
    expect(problemWith(website({ url: 'https://has space.example/' }))).toMatch(/https/);
    expect(problemWith(website({ url: undefined }))).toMatch(/https/);
    expect(problemWith(website({ source_urls: [] }))).toMatch(/source_urls/);
    expect(problemWith(website({ source_urls: ['http://x.example/'] }))).toMatch(/source_urls/);
    expect(problemWith(website({ source_urls: Array(6).fill('https://x.example/') }))).toMatch(/source_urls/);
    expect(problemWith(website({ authoritative: 'yes' }))).toMatch(/authoritative/);
    expect(problemWith(website({ note: 'x'.repeat(301) }))).toMatch(/note/);
    expect(problemWith(website({ pars: [3] }))).toMatch(/no pars/);
  });

  it('checks the pars', () => {
    for (const bad of [[], [3, 7, 3], [3, 1, 3], [3, 2.5], [3, null], 'abc', Array(37).fill(3)]) {
      expect(problemWith(pars({ pars: bad }))).toMatch(/pars needs/);
    }
    expect(problemWith(pars({ pars: Array(36).fill(6) }))).toBeNull();
    expect(problemWith(pars({ url: 'https://x.example/' }))).toMatch(/no url/);
  });
});

describe('checkFindings', () => {
  it('keeps the good ones, drops the bad ones with why, and keeps only the first for a course and kind', () => {
    const { send, dropped } = checkFindings([website(), website({ course_id: 'bad' }), pars(), website({ url: 'https://other.example/' }), website({ course_id: ID2 })]);
    expect(send.map((s) => `${s.course_id}:${s.kind}`)).toEqual([`${ID}:website`, `${ID}:pars`, `${ID2}:website`]);
    expect(dropped.map((d) => [d.index, d.problem])).toEqual([[1, expect.stringMatching(/course id/)], [3, expect.stringMatching(/second finding/)]]);
  });

  it('refuses something that is not a list', () => {
    expect(() => checkFindings({})).toThrow('list');
  });
});

describe('extractFindings', () => {
  const list = [website()];
  it('reads a fenced json block, the last one if there are several', () => {
    expect(extractFindings('Here you go:\n```json\n' + JSON.stringify(list) + '\n```\nDone.')).toEqual(list);
    expect(extractFindings('```json\n[1]\n```\nthen\n```\n' + JSON.stringify(list) + '\n```')).toEqual(list);
  });

  it('reads a bare list, even with words around it', () => {
    expect(extractFindings('Findings: ' + JSON.stringify(list) + ' (that is all)')).toEqual(list);
    expect(extractFindings('[]')).toEqual([]);
    expect(extractFindings('Nothing found:\n```json\n[]\n```')).toEqual([]);
  });

  it('refuses an answer with no list, broken JSON or something that is not a list', () => {
    expect(() => extractFindings('I could not find anything.')).toThrow('No list');
    expect(() => extractFindings('')).toThrow('No list');
    expect(() => extractFindings(undefined)).toThrow('No list');
    expect(() => extractFindings('[{"course_id": ')).toThrow('No list');
    expect(() => extractFindings('```json\n[{"a": }]\n```')).toThrow('not valid JSON');
    expect(() => extractFindings('[1, 2')).toThrow('No list');
  });
});

describe('readKey', () => {
  it('prefers the environment, then the file, and says what is missing without printing anything', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
    expect(() => readKey({}, home)).toThrow('No research key');
    fs.writeFileSync(path.join(home, '.discores-research-key'), '  key-from-file\n');
    expect(readKey({}, home)).toBe('key-from-file');
    expect(readKey({ DISCORES_RESEARCH_KEY: ' key-from-env ' }, home)).toBe('key-from-env');
  });
});

describe('publicSettings', () => {
  it('uses the environment, or what the app ships with', () => {
    const eas = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eas-')), 'eas.json');
    fs.writeFileSync(eas, JSON.stringify({ build: { production: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://x.supabase.co/', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon' } } } }));
    expect(publicSettings({}, eas)).toEqual({ url: 'https://x.supabase.co', key: 'anon' });
    expect(publicSettings({ SUPABASE_URL: 'https://y.example', SUPABASE_ANON_KEY: 'k' }, eas)).toEqual({ url: 'https://y.example', key: 'k' });
    expect(() => publicSettings({}, path.join(os.tmpdir(), 'missing.json'))).toThrow('No Supabase');
  });
});

describe('talking to the database', () => {
  const settings = { url: 'https://db.example', key: 'anon' };
  const reply = (body, ok = true, status = 200) => ({ ok, status, json: async () => body, text: async () => JSON.stringify(body) });

  it('asks for the next courses with the key in the body and the anon key in the headers', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply([{ id: ID, name: 'Maple Hill', area: 'Raleigh, NC' }]));
    const courses = await nextCourses({ settings, key: 'the-secret-key-1234567', n: 7, fetchImpl });
    expect(courses).toEqual([{ id: ID, name: 'Maple Hill', area: 'Raleigh, NC' }]);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://db.example/rest/v1/rpc/next_courses_to_research');
    expect(JSON.parse(options.body)).toEqual({ p_key: 'the-secret-key-1234567', p_n: 7 });
    expect(options.headers.apikey).toBe('anon');
    expect(url).not.toContain('the-secret-key');
  });

  it('sends only the findings that pass, and reports what was dropped', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply([{ course_id: ID, kind: 'website', status: 'accepted' }]));
    const out = await submitFindings({ settings, key: 'the-secret-key-1234567', findings: [website(), website({ url: 'http://bad.example/', kind: 'map' })], fetchImpl });
    expect(out.sent).toBe(1);
    expect(out.dropped).toHaveLength(1);
    expect(out.results).toEqual([{ course_id: ID, kind: 'website', status: 'accepted' }]);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).p_items).toHaveLength(1);
  });

  it('makes no call at all when nothing passes', async () => {
    const fetchImpl = jest.fn();
    const out = await submitFindings({ settings, key: 'k'.repeat(20), findings: [website({ course_id: 'bad' })], fetchImpl });
    expect(out).toMatchObject({ sent: 0, results: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('turns a refusal into a short message without the key', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply({ message: 'not allowed' }, false, 400));
    await expect(nextCourses({ settings, key: 'the-secret-key-1234567', fetchImpl })).rejects.toThrow('next_courses_to_research: HTTP 400');
    await expect(nextCourses({ settings, key: 'the-secret-key-1234567', fetchImpl })).rejects.not.toThrow('the-secret-key');
  });
});
describe('upgradeLinks', () => {
  const answers = (status) => jest.fn(async () => ({ status }));

  it('upgrades an http link whose https address answers, and source_urls', async () => {
    const fetchImpl = answers(200);
    const [f] = await upgradeLinks([website({ url: 'http://town.example/disc-golf', source_urls: ['http://town.example/disc-golf'] })], { fetchImpl });
    expect(f.url).toBe('https://town.example/disc-golf');
    expect(f.source_urls).toEqual(['https://town.example/disc-golf']);
    expect(fetchImpl).toHaveBeenCalledWith('https://town.example/disc-golf', expect.objectContaining({ redirect: 'follow' }));
    expect(problemWith(f)).toBeNull();
  });

  it('counts a bot-blocking 403 as answering, but not a server error', async () => {
    expect((await upgradeLinks([website({ url: 'http://a.example/' })], { fetchImpl: answers(403) }))[0].url).toBe('https://a.example/');
    expect((await upgradeLinks([website({ url: 'http://a.example/' })], { fetchImpl: answers(404) }))[0].url).toBe('http://a.example/');
    expect((await upgradeLinks([website({ url: 'http://a.example/' })], { fetchImpl: answers(503) }))[0].url).toBe('http://a.example/');
  });

  it('leaves the link as http when https cannot be reached, so it is dropped', async () => {
    const fetchImpl = jest.fn(async () => { throw new Error('connect failed'); });
    const [f] = await upgradeLinks([website({ url: 'http://nohttps.example/' })], { fetchImpl });
    expect(f.url).toBe('http://nohttps.example/');
    expect(problemWith(f)).toMatch(/https/);
  });

  it('leaves https links, pars and odd input alone without fetching', async () => {
    const fetchImpl = jest.fn();
    const input = [website(), pars(), null];
    expect(await upgradeLinks(input, { fetchImpl })).toEqual(input);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
describe('verifyLinks', () => {
  const answers = (status) => jest.fn(async () => ({ status }));

  it('keeps links that load, including ones that turn bots away', async () => {
    expect(await linkProblem('https://a.example/', { fetchImpl: answers(200) })).toBeNull();
    expect(await linkProblem('https://a.example/', { fetchImpl: answers(403) })).toBeNull();
  });

  it('marks a link that is gone or unreachable, and problemWith then drops it with the reason', async () => {
    const [gone] = await verifyLinks([website({ kind: 'map', url: 'https://a.example/map.pdf' })], { fetchImpl: answers(404) });
    expect(problemWith(gone)).toMatch(/HTTP 404/);
    const fetchImpl = jest.fn(async () => { throw new Error('connect failed'); });
    const [down] = await verifyLinks([website()], { fetchImpl });
    expect(problemWith(down)).toMatch(/no answer/);
    expect(checkFindings([gone, down, pars()]).send).toEqual([pars()]);
  });

  it('does not fetch for pars or when the link is not https', async () => {
    const fetchImpl = jest.fn();
    const input = [pars(), website({ url: 'http://x.example/' })];
    expect(await verifyLinks(input, { fetchImpl })).toEqual(input);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
