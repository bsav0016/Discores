const { approvePage } = require('./courseApprove');
const { buildCourseSite } = require('./courseSite');

const config = { siteUrl: 'https://example.test/Discores/', appStoreUrl: '', playStoreUrl: '', supabaseUrl: 'https://project.example/', supabaseKey: 'public-anon-key' };
const shell = (p) => `<html>${p.head || ''}<body>${p.body}</body></html>`;

describe('the approval page', () => {
  const page = approvePage(config, shell);

  it('shows the comment and approves it only when the button is pressed', () => {
    expect(page).toContain("call('ig_comment_preview', { p_token: token })");
    expect(page).toContain('Send this comment');
    // ig_approve is only called from the button's click handler, never on load
    const approves = page.split("call('ig_approve'");
    expect(approves).toHaveLength(2);
    expect(approves[0].slice(-200)).toContain("getElementById('go').onclick");
  });

  it('checks the token is a uuid, escapes what it shows, and only links to instagram', () => {
    expect(page).toContain('[0-9a-f]{8}-[0-9a-f]{4}');
    expect(page).toContain('esc(c.body)');
    expect(page).toContain('instagram\\.com');
  });

  it('words a follow as a follow, and a comment as before', () => {
    expect(page).toContain("/^Follow @/.test(c.body)");
    expect(page).toContain("'Approve a follow'");
    expect(page).toContain("(follow ? 'Follow this account' : 'Send this comment')");
    expect(page).toContain("(follow ? 'Open the profile' : 'Open the post')");
    expect(page).toContain("'Approved. It will be ' + verb + ' from your PC within a few minutes.'");
    expect(page).toContain('Send this comment');
  });

  it('keeps search engines out and sends only the public key', () => {
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).toContain('public-anon-key');
    expect(approvePage({ ...config, supabaseKey: 'k</script><b>' }, shell)).not.toContain('k</script>');
  });
});

describe('in the built site', () => {
  const site = buildCourseSite([{ id: '1', name: 'Maple Hill', area: 'Raleigh, NC', location: null, exact: { lon: -78.6, lat: 35.8 }, verifiedPars: null, research: null }], config);
  const file = (p) => site.files.find((f) => f.path === p)?.content;

  it('is written but not in the sitemap', () => {
    expect(file('courses/approve.html')).toContain('<h1 id="ttl">Approve a comment</h1>');
    expect(file('sitemap.xml')).not.toContain('approve.html');
  });
});
