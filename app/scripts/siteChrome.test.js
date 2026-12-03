const chrome = require('./siteChrome');

describe('the shared header and footer', () => {
  it('links the main pages, relative to where the page sits', () => {
    const top = chrome.header('');
    for (const href of ['index.html', 'courses/index.html', 'courses/map.html', 'faq.html', 'support.html', 'index.html#app']) expect(top).toContain(`href="${href}"`);
    expect(chrome.header('../')).toContain('href="../courses/map.html"');
    expect(chrome.header('../../')).toContain('src="../../img/icon.png"');
  });

  it('puts the credit line and the other sites in the footer, and the legal links', () => {
    const foot = chrome.footer('', 'Some data from OpenStreetMap.');
    expect(foot).toContain('Some data from OpenStreetMap.');
    expect(foot).toContain('Math Mad Minute');
    for (const href of ['privacy.html', 'terms.html', 'delete-account.html', 'press.html']) expect(foot).toContain(`href="${href}"`);
    expect(chrome.footer('')).not.toContain('<p></p>');
  });

  it('uses system fonts and no outside hosts', () => {
    expect(chrome.CSS).toContain('system-ui');
    expect(chrome.CSS).not.toMatch(/https?:\/\//);
    expect(chrome.CSS).toContain('prefers-color-scheme: dark');
  });
});
