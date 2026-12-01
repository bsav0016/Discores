const fs = require('fs');
const path = require('path');
const { APPS, moreFrom } = require('./moreApps');

const SELF = 'discores';
const SITE_DIR = path.join(__dirname, '../../site');

describe('moreFrom', () => {
  test('links to every other site with a few words, and never to the site itself', () => {
    const line = moreFrom(SELF);
    const self = APPS.find((app) => app.key === SELF);
    expect(line.startsWith('More from Savidge Apps: ')).toBe(true);
    expect(line).not.toContain(self.url);
    for (const app of APPS.filter((a) => a.key !== SELF)) {
      expect(line).toContain(`<a href="${app.url}">${app.name}</a> (${app.text})`);
    }
    expect(line.match(/<a /g)).toHaveLength(APPS.length - 1);
  });

  test('the list holds the five sites, each with an https address under the GitHub Pages site', () => {
    expect(APPS.map((a) => a.key)).toEqual(['discores', 'mad-minute', 'aft', 'diagonal-duel', 'frameon']);
    for (const app of APPS) {
      expect(app.url).toMatch(/^https:\/\/bsav0016\.github\.io\/[A-Za-z]+\/$/);
      expect(app.text.length).toBeGreaterThan(10);
    }
  });

  test('refuses a site it does not know, so a typo cannot silently list every site', () => {
    expect(() => moreFrom('nope')).toThrow('Unknown site');
  });
});

describe('the pages', () => {
  const pages = fs.readdirSync(SITE_DIR).filter((f) => f.endsWith('.html') && !f.startsWith('google'));

  test('every page of the site carries the line once, in its footer', () => {
    expect(pages.length).toBeGreaterThanOrEqual(7);
    for (const file of pages) {
      const html = fs.readFileSync(path.join(SITE_DIR, file), 'utf8');
      const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
      expect({ file, count: footer.split(moreFrom(SELF)).length - 1 }).toEqual({ file, count: 1 });
    }
  });

});

describe('the generated course pages', () => {
  const { buildCourseSite } = require('./courseSite');
  test('carry the line once in their footer too', () => {
    const site = buildCourseSite(
      [{ id: '1', name: 'Maple Hill', area: 'Raleigh, NC', location: null, verifiedPars: [3, 4, 3] }, { id: '2', name: 'Kuusi', area: 'Espoo, FI', location: null, verifiedPars: null }],
      { siteUrl: 'https://example.test/Discores/' },
    );
    const pages = site.files.filter((f) => f.path.endsWith('.html'));
    expect(pages.length).toBeGreaterThanOrEqual(4);
    for (const { path: file, content } of pages) {
      const footer = content.slice(content.indexOf('<footer'), content.indexOf('</footer>'));
      expect({ file, count: footer.split(moreFrom(SELF)).length - 1 }).toEqual({ file, count: 1 });
    }
  });
});
