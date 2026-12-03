const fs = require('node:fs');
const path = require('node:path');

// The pages written by build-site.mjs are committed, so these read them as published.
const site = (p) => fs.readFileSync(path.join(__dirname, '..', '..', 'site', p), 'utf8');

describe('the download page (get.html)', () => {
  const page = site('get.html');
  it('is kept out of search, and sends a phone to its own store with the web-get campaign', () => {
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).toContain('id="get-ios" href="https://apps.apple.com/');
    expect(page).toContain('ct=web-get');
    expect(page).toContain('id="get-android" href="https://play.google.com/');
    expect(page).toContain('utm_campaign%3Dweb-get');
    expect(page).toContain('/iPhone|iPad|iPod/i');
    expect(page).toContain('/Android/i');
  });
  it('still shows both buttons to anyone else, and the script only reads the buttons', () => {
    expect(page).toContain('Get it on the App Store');
    expect(page).toContain('Get it on Google Play');
    expect(page).not.toMatch(/location\.replace\(['"]http/);
  });
});

describe('the QR code on the home page', () => {
  it('is an image that opens the download page, and is hidden on phones', () => {
    const home = site('index.html');
    expect(home).toContain('src="img/get-qr.svg"');
    expect(home).toMatch(/@media \(max-width:760px\), \(hover:none\) \{ \.qr \{ display:none; \} \}/);
    const svg = site('img/get-qr.svg');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).not.toContain('<script');
  });
});
