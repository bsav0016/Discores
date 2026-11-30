# Counting visits to the website

The Discores website (the GitHub Pages site built from `site/`) can count visitors with [GoatCounter](https://www.goatcounter.com). It is off until you turn it on, it is for the website only, and the app has no analytics.

What it does and does not do: GoatCounter sets no cookies and does not store the visitor's IP address. It records the page, where the visit came from (for example Google), the browser, screen size and country. You see totals only. It ignores visits from local addresses (localhost, a file, a private network). The privacy policy says so (section "Website visits"). Hosted GoatCounter is free for non-commercial use.

## Turn it on

1. In GoatCounter (an account, with a dashboard at `https://<code>.goatcounter.com`), set the site's domain to `bsav0016.github.io` under **Settings > Site settings > Your site**. All of the GitHub Pages sites share that address and differ only by path (`/Discores/`, `/MadMinute/`, ...), so one GoatCounter site counts all of them. In the dashboard, type the site's path (for example `/Discores/`) into **Filter paths** to see one site on its own.
2. In the GitHub repository: **Settings > Secrets and variables > Actions > Variables > New repository variable**. Name `GOATCOUNTER_CODE`, value the code only (`bsav0016`, not the address). It is public by design: it ends up in every page's source.
3. Run the **Publish site** workflow (Actions > Publish site > Run workflow), or wait for Monday's scheduled run. The step "Add the visitor counter" says how many pages it changed.
4. Open the site, then reload the GoatCounter dashboard: your visit should show within a minute. (To leave yourself out, open the site once with `#toggle-goatcounter` added to the address; that sets a flag in your browser.)

To turn it off, delete the variable and run the workflow again.

## Details

- `app/scripts/analytics.js` adds one `<script>` to the head of every built page, in the CI copy only (nothing is committed). With no `GOATCOUNTER_CODE` it changes nothing. The Google verification file is left alone.
- A code that is not made of lowercase letters, digits and hyphens fails the build rather than putting odd text in every page.
- Running the workflow twice does not add the counter twice.
- If an ad blocker blocks GoatCounter (`gc.zgo.at`), that visitor is not counted, so the numbers are a floor.
