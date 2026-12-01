const { makeClient, buildSection } = require('./traffic-digest');

const NOW = new Date('2026-12-07T14:23:45Z');
const reply = (status, body, headers = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (name) => headers[name] ?? null },
  json: async () => body,
});

describe('makeClient', () => {
  it('sends the key only as a bearer token to the GoatCounter site, with the query', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply(200, { hits: [], more: false }));
    await makeClient({ code: 'bsav0016', token: 'secret-key', fetchImpl, gap: 0 }).hits({ start: '2026-11-30T14:00:00Z', limit: 100 });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://bsav0016.goatcounter.com/api/v0/stats/hits?start=2026-11-30T14%3A00%3A00Z&limit=100');
    expect(options.headers.Authorization).toBe('Bearer secret-key');
    expect(url).not.toContain('secret-key');
  });

  it('asks for a path\'s referrers by its id', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply(200, { refs: [] }));
    await makeClient({ code: 'bsav0016', token: 't', fetchImpl, gap: 0 }).refs(42, { limit: 10 });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://bsav0016.goatcounter.com/api/v0/stats/hits/42?limit=10');
  });

  it('waits and retries once when rate limited, then gives up with a plain message', async () => {
    const limited = reply(429, {}, { 'X-Rate-Limit-Reset': '0' });
    const fetchImpl = jest.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(reply(200, { ok: true }));
    expect(await makeClient({ code: 'c', token: 't', fetchImpl, gap: 0 }).hits({})).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const always = jest.fn().mockResolvedValue(limited);
    await expect(makeClient({ code: 'c', token: 't', fetchImpl: always, gap: 0 }).hits({})).rejects.toThrow('429');
  });

  it('reports a refusal with its status and GoatCounter\'s message', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply(401, { error: 'unauthorized' }));
    await expect(makeClient({ code: 'c', token: 't', fetchImpl, gap: 0 }).hits({})).rejects.toThrow('HTTP 401 for /stats/hits: unauthorized');
  });
});

describe('buildSection', () => {
  const hits = { hits: [{ path: '/Discores/', path_id: 1, count: 3, event: false }], more: false };

  it('builds the table from the API', async () => {
    const fetchImpl = jest.fn(async (url) => (url.includes('/stats/hits/1') ? reply(200, { refs: [{ name: 'google.com', count: 3 }] }) : reply(200, hits)));
    const text = await buildSection({ token: 'k', now: NOW, fetchImpl, gap: 0 });
    expect(text).toContain('| Discores | 3 | 3 | same |');
    expect(text).toContain('google.com (3)');
  });

  it('says why when the token is missing, without throwing', async () => {
    const text = await buildSection({ token: '', now: NOW, fetchImpl: jest.fn(), gap: 0 });
    expect(text).toContain('Not available this week: GOATCOUNTER_API_TOKEN is not set');
  });

  it('says why when the API fails, and never repeats the key', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(reply(403, { error: 'your key secret-key lacks permission' }));
    const text = await buildSection({ token: 'secret-key', now: NOW, fetchImpl, gap: 0 });
    expect(text).toContain('Not available this week: GoatCounter answered HTTP 403 for /stats/hits');
    expect(text).not.toContain('secret-key');
  });
});
