// The look every public Discores page shares: colours, type, buttons, the header and the footer. Both page builders (build-site.mjs
// for the home, legal and help pages, courseSite.js for the course pages and the map) use it, so a visitor sees one site.
// System fonts only, and no third-party scripts or styles here: the site says "no tracking", and a web font host would see every
// visitor's address. The two themes follow the visitor's device setting.
const { moreFrom } = require('./moreApps');

const CSS = `
  :root { --bg:#f3f5ef; --card:#fff; --ink:#14201a; --muted:#5f6c63; --brand:#125c36; --brand-ink:#fff; --soft:#e3efe7; --line:#dfe4da; --hero:#dcebe1; --accent:#c8742b; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0f1712; --card:#16211a; --ink:#e8efe9; --muted:#9fb0a3; --brand:#6fcf97; --brand-ink:#0f1712; --soft:#1d2e23; --line:#26352b; --hero:#15271c; --accent:#e29a5a; } }
  * { box-sizing:border-box; } [hidden] { display:none !important; }
  body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  main { max-width:720px; margin:0 auto; padding:8px 16px 64px; } main.wide { max-width:1040px; }
  article { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:8px 24px 24px; }
  h1 { font-size:28px; line-height:1.2; margin:24px 0 8px; text-wrap:balance; } h2 { font-size:20px; margin:28px 0 4px; text-wrap:balance; }
  a { color:var(--brand); } ul { padding-left:22px; } .step { margin:6px 0; }
  a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
  .top { display:flex; align-items:center; flex-wrap:wrap; gap:8px 22px; padding:14px 0 10px; }
  .brand { display:flex; align-items:center; gap:10px; font-weight:800; font-size:20px; letter-spacing:-.3px; color:var(--ink); text-decoration:none; margin-right:auto; }
  .brand img { width:32px; height:32px; border-radius:8px; display:block; }
  .top nav { display:flex; flex-wrap:wrap; gap:4px 20px; font-weight:600; font-size:15px; } .top nav a { color:var(--ink); text-decoration:none; padding:6px 0; border-bottom:2px solid transparent; }
  .top nav a:hover { border-bottom-color:var(--brand); }
  .btn { display:inline-block; background:var(--brand); color:var(--brand-ink); text-decoration:none; font-weight:700; padding:12px 22px; border-radius:12px; border:2px solid var(--brand); font-size:16px; cursor:pointer; font-family:inherit; line-height:1.3; }
  .btn.soft { background:var(--soft); color:var(--brand); border-color:var(--soft); } .btn.alt { background:transparent; color:var(--brand); }
  .btn.small { padding:8px 16px; font-size:15px; }
  .site-footer { color:var(--muted); font-size:14px; margin-top:32px; padding-top:18px; border-top:1px solid var(--line); }
  .site-footer a { color:var(--muted); } .site-footer .links { display:flex; flex-wrap:wrap; gap:4px 18px; margin-bottom:10px; font-weight:600; }
  @media (max-width:560px) { .top nav { order:3; width:100%; } .top .btn { margin-left:auto; } }
`;

/** The header. `up` is the way back to the site's root ('' on a top page, '../' one folder down). */
function header(up = '') {
  return `<header class="top">
<a class="brand" href="${up}index.html"><img src="${up}img/icon.png" alt="" width="32" height="32">Discores</a>
<nav aria-label="Main"><a href="${up}courses/index.html">Find courses</a><a href="${up}courses/map.html">Map</a><a href="${up}faq.html">FAQ</a><a href="${up}support.html">Support</a></nav>
<a class="btn small" href="${up}index.html#app">Get the app</a>
</header>`;
}

/** The footer: the pages people look for, then the credit line (course pages) and the other Savidge Apps sites. */
function footer(up = '', credit = '') {
  return `<footer class="site-footer">
<div class="links"><a href="${up}courses/index.html">All courses</a><a href="${up}faq.html">FAQ</a><a href="${up}support.html">Support</a><a href="${up}press.html">Press</a><a href="${up}privacy.html">Privacy</a><a href="${up}terms.html">Terms</a><a href="${up}delete-account.html">Delete your account</a></div>
<p>Discores is a free disc golf scorecard by Savidge Apps. <a href="mailto:savidgeapps@gmail.com">savidgeapps@gmail.com</a></p>
${credit ? `<p>${credit}</p>\n` : ''}<p>${moreFrom('discores')}</p>
</footer>`;
}

module.exports = { CSS, header, footer };
