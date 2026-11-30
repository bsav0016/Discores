# Counting visits to the website

The Discores website (the GitHub Pages site built from `site/`) can count visitors with [Umami](https://umami.is). It is off until you turn it on, it is for the website only, and the app has no analytics.

What it does and does not do: Umami sets no cookies, keeps no IP address or other personal data, and does not count a browser that sends Do Not Track. You see totals per page, referrers (for example Google), countries, browsers and device types. The privacy policy says so (section "Website visits").

## Turn it on

1. In Umami cloud (cloud.umami.is, which has a free plan), choose **Websites > Add website**. Name `Discores`, domain `bsav0016.github.io` (or your custom domain, see `CUSTOM_DOMAIN.md`).
2. Open the website's settings and copy its **Website ID** (a UUID). It is public by design: it ends up in every page's source.
3. In the GitHub repository: **Settings > Secrets and variables > Actions > Variables > New repository variable**. Name `UMAMI_SITE_ID`, value the ID.
4. Run the **Publish site** workflow (Actions > Publish site > Run workflow), or wait for Monday's scheduled run. The step "Add the visitor counter" says how many pages it changed.
5. Open the site, then Umami's **Realtime** page: your visit should show within a minute. (Visits from your own browser count too; turn on Do Not Track in the browser or add your own IP to Umami's ignore list if that bothers you.)

To turn it off, delete the variable and run the workflow again.

## Details

- `app/scripts/analytics.js` adds one `<script>` to the head of every built page, in the CI copy only (nothing is committed). With no `UMAMI_SITE_ID` it changes nothing. The Google verification file is left alone.
- `data-domains` is the host of `SITE_URL` (default `bsav0016.github.io`), so a copy on another address or `localhost` is never counted.
- Optional variable `UMAMI_SRC`: the address of the script if you host Umami yourself (default Umami cloud's).
- The page checks for the counter before it is added, so running the workflow twice does not add it twice.
