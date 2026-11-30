const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scriptTag, addAnalytics, applyToDir } = require('./analytics');

const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const page = '<!doctype html><html><head><title>x</title></head><body>hi</body></html>';

describe('scriptTag', () => {
  it('is nothing without a site id', () => {
    expect(scriptTag({})).toBeNull();
    expect(scriptTag({ siteId: '' })).toBeNull();
  });

  it('counts only the real site, honours Do Not Track and loads from Umami cloud by default', () => {
    expect(scriptTag({ siteId: ID, siteUrl: 'https://bsav0016.github.io/Discores/' })).toBe(
      `<script defer src="https://cloud.umami.is/script.js" data-website-id="${ID}" data-domains="bsav0016.github.io" data-do-not-track="true"></script>`,
    );
  });

  it('follows a custom address and a self-hosted script', () => {
    const tag = scriptTag({ siteId: ID, siteUrl: 'https://discores.app/', src: 'https://stats.example.com/s.js' });
    expect(tag).toContain('data-domains="discores.app"');
    expect(tag).toContain('src="https://stats.example.com/s.js"');
  });

  it('refuses a site id that is not an id, and a script that is not https', () => {
    expect(() => scriptTag({ siteId: 'abc"><script>x' })).toThrow(/not a site id/);
    expect(() => scriptTag({ siteId: ID, src: 'http://stats.example.com/s.js' })).toThrow(/https/);
  });
});

describe('addAnalytics', () => {
  it('puts the tag at the end of the head and nowhere else', () => {
    const out = addAnalytics(page, { siteId: ID });
    expect(out).toContain(`data-website-id="${ID}"`);
    expect(out.indexOf('<script')).toBeLessThan(out.indexOf('</head>'));
    expect(out.split('<script').length).toBe(2);
    expect(out.endsWith('<body>hi</body></html>')).toBe(true);
  });

  it('changes nothing without a site id, twice over, or on a page with no head', () => {
    expect(addAnalytics(page, {})).toBe(page);
    const once = addAnalytics(page, { siteId: ID });
    expect(addAnalytics(once, { siteId: ID })).toBe(once);
    expect(addAnalytics('google-site-verification: google123.html', { siteId: ID })).toBe('google-site-verification: google123.html');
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
    expect(applyToDir(dir, { siteId: ID })).toBe(2);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain(ID);
    expect(fs.readFileSync(path.join(dir, 'courses', 'nc.html'), 'utf8')).toContain(ID);
    expect(fs.readFileSync(path.join(dir, 'googleabc.html'), 'utf8')).toBe(page);
    expect(fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8')).toBe('<urlset></urlset>');
    expect(applyToDir(dir, { siteId: ID })).toBe(0);
  });
});
