// The page the owner's Instagram review email links to (courses/approve.html?t=<token>). It shows the exact comment drafted for a
// post and one button, "Send this comment", which approves it (database function ig_approve, migration 0039); the owner's PC
// then posts what was approved. The comment is only approved when the button is pressed: opening the link, or a mail program
// scanning it, never approves anything. The token is a long random id that only exists in the owner's email.
// Not for search engines (noindex) and not in the sitemap. It sends nothing but the token to the database, with the public key.

function approvePage(config, shell) {
  const settings = JSON.stringify({ url: String(config.supabaseUrl || '').replace(/\/$/, ''), key: config.supabaseKey || '' }).replace(/</g, '\\u003c');
  const title = 'Approve a comment | Discores';
  const body = `<h1 id="ttl">Approve a comment</h1>
<div id="box"><p>Loading...</p></div>
<script>
(function () {
  var S = ${settings};
  var el = document.getElementById('box');
  var token = new URLSearchParams(location.search).get('t') || '';
  var say = function (html) { el.innerHTML = html; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var call = function (fn, args) {
    return fetch(S.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: S.key, Authorization: 'Bearer ' + S.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)); });
  };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) { say('<p>This link is not complete. Open it again from the email.</p>'); return; }
  call('ig_comment_preview', { p_token: token }).then(function (c) {
    if (!c) { say('<p>This comment was not found.</p>'); return; }
    // A follow (a row whose text is "Follow @name") is approved the same way as a comment; only the words change.
    var follow = /^Follow @/.test(c.body), verb = follow ? 'followed' : 'posted';
    if (follow) document.getElementById('ttl').textContent = 'Approve a follow';
    var done = 'Approved. It will be ' + verb + ' from your PC within a few minutes.';
    var post = /^https:\\/\\/www\\.instagram\\.com\\//.test(c.url) ? '<p><a href="' + esc(c.url) + '" rel="nofollow noopener">' + (follow ? 'Open the profile' : 'Open the post') + '</a>' + (follow ? '' : ' by @' + esc(c.handle)) + '</p>' : '';
    var quote = '<blockquote style="margin:12px 0;padding:10px 14px;border-left:4px solid #1b7f4b;background:#f3f5ef;border-radius:6px">' + esc(c.body) + '</blockquote>';
    if (c.status === 'approved' || c.status === 'sent') { say(post + quote + '<p><strong>' + (c.status === 'sent' ? 'Already sent.' : done) + '</strong></p>'); return; }
    if (c.status === 'expired') { say(post + quote + '<p>This one is too old to send (comments are only sent within three days).</p>'); return; }
    if (c.status === 'failed') { say(post + quote + '<p>This one could not be ' + verb + '. Do it by hand if you like.</p>'); return; }
    say(post + quote + '<p><button id="go" type="button" style="font-size:18px;padding:12px 20px;border:0;border-radius:10px;background:#1b7f4b;color:#fff;cursor:pointer">' + (follow ? 'Follow this account' : 'Send this comment') + '</button></p>' +
        '<p style="color:#667064;font-size:14px">It is ' + verb + ' from the Discores account on your PC. Close this page to skip it.</p>');
    document.getElementById('go').onclick = function () {
      this.disabled = true;
      call('ig_approve', { p_token: token }).then(function (r) {
        say(post + quote + '<p><strong>' + (r === 'approved' ? done : r === 'already' ? 'Already approved.' : r === 'expired' ? 'Too old to send.' : 'Not found.') + '</strong></p>');
      }).catch(function () { say(post + quote + '<p>Could not reach the server. Try again in a moment.</p>'); });
    };
  }).catch(function () { say('<p>Could not reach the server. Try again in a moment.</p>'); });
})();
</script>`;
  return shell({ title, description: 'Approve a drafted comment.', canonical: `${config.siteUrl}courses/approve.html`, body, depth: 1, jsonLd: null, head: '<meta name="robots" content="noindex">' });
}

module.exports = { approvePage };
