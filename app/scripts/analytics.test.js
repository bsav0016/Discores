const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scriptTag, addAnalytics, applyToDir, resolveCode, DEFAULT_CODE } = require('./analytics');

const page = '<!doctype html><html><head><title>x</title></head><body>hi</body></html>';

describe('scriptTag', () => {
  it('is nothing without a site code', () => {
    expect(scriptTag({})).toBeNull();
    expect(scriptTag({ code: '' })).toBeNull();
  });

  it('points the counter at the site code', () => {
    expect(scriptTag({ code: 'discores' })).toBe(
      '<script data-goatcounter="https://discores.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>',
    );
  });

  it('refuses a code that is not a site code, so odd text never reaches every page', () => {
    expect(() => scriptTag({ code: 'abc"><script>x' })).toThrow(/not a site code/);
    expect(() => scriptTag({ code: 'Has Spaces' })).toThrow(/not a site code/);
    expect(() => scriptTag({ code: 'a.b' })).toThrow(/not a site code/);
  });
});

describe('addAnalytics', () => {
  it('puts the tag at the end of the head and nowhere else', () => {
    const out = addAnalytics(page, { code: 'discores' });
    expect(out).toContain('data-goatcounter="https://discores.goatcounter.com/count"');
    expect(out.indexOf('<script')).toBeLessThan(out.indexOf('</head>'));
    expect(out.split('<script').length).toBe(2);
    expect(out.endsWith('<body>hi</body></html>')).toBe(true);
  });

  it('changes nothing without a code, twice over, or on a page with no head', () => {
    expect(addAnalytics(page, {})).toBe(page);
    const once = addAnalytics(page, { code: 'discores' });
    expect(addAnalytics(once, { code: 'discores' })).toBe(once);
    expect(addAnalytics('google-site-verification: google123.html', { code: 'discores' })).toBe('google-site-verification: google123.html');
  });
});

describe('applyToDir', () => {
  it('adds the counter to every page, including pages in folders, and skips the Google verification file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
    fs.mkdirSync(path.join(dir, 'courses'));
    fs.writeFileSync(path.join(dir, 'index.html'), page);
    fs.writeFileSync(path.join(dir, 'courses', 'nc.html'), page);
    fs.writeFileSync(path.join(dir, 'googleabc.html'), page);
    fs.writeFileSync(path.join(dir, 'sitemap.xml'), '<urlset></urlset>');
    expect(applyToDir(dir, { code: 'discores' })).toBe(2);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('goatcounter.com/count');
    expect(fs.readFileSync(path.join(dir, 'courses', 'nc.html'), 'utf8')).toContain('goatcounter.com/count');
    expect(fs.readFileSync(path.join(dir, 'googleabc.html'), 'utf8')).toBe(page);
    expect(fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8')).toBe('<urlset></urlset>');
    expect(applyToDir(dir, { code: 'discores' })).toBe(0);
  });
});

describe('resolveCode', () => {
  it('uses the shared site when nothing is set', () => {
    expect(DEFAULT_CODE).toBe('bsav0016');
    expect(resolveCode(undefined)).toBe('bsav0016');
    expect(resolveCode('')).toBe('bsav0016');
    expect(resolveCode('  ')).toBe('bsav0016');
  });

  it('takes another site code when one is set', () => {
    expect(resolveCode('other-site')).toBe('other-site');
    expect(resolveCode(' other-site ')).toBe('other-site');
  });

  it('is switched off by off, none, false, 0 or no, in any case', () => {
    for (const value of ['off', 'OFF', 'none', 'false', '0', 'no', ' Off ']) expect(resolveCode(value)).toBeNull();
  });
});
