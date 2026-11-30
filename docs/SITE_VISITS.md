# Counting visits to the website

The Discores website (the GitHub Pages site built from `site/`) can count visitors with [GoatCounter](https://www.goatcounter.com). It is on by default, it is for the website only, and the app has no analytics.

What it does and does not do: GoatCounter sets no cookies and does not store the visitor's IP address. It records the page, where the visit came from (for example Google), the browser, screen size and country. You see totals only. It ignores visits from local addresses (localhost, a file, a private network). The privacy policy says so (section "Website visits"). Hosted GoatCounter is free for non-commercial use.

## Turn it on

It is on by default. All the GitHub Pages sites share one GoatCounter site (domain `bsav0016.github.io`, dashboard `https://bsav0016.goatcounter.com`) and differ only by path, so type `/Discores/` into **Filter paths** in the dashboard to see this site on its own.

After a publish (merging a change to the site does it; or run the **Publish site** workflow by hand), open the site, then reload the dashboard: your visit should show within a minute. To leave yourself out of the numbers, open the site once with `#toggle-goatcounter` added to the address; that sets a flag in your browser.

To turn it off: in this GitHub repository, **Settings > Secrets and variables > Actions > Variables**, add `GOATCOUNTER_CODE` with the value `off`, then run the workflow again. (Any other value is used as a different GoatCounter site code.)

## Details

- `app/scripts/analytics.js` adds one `<script>` to the head of every built page, in the CI copy only (nothing is committed). With `GOATCOUNTER_CODE` set to `off` it changes nothing. The Google verification file is left alone.
- A code (when you set one) that is not made of lowercase letters, digits and hyphens fails the build rather than putting odd text in every page.
- Running the workflow twice does not add the counter twice.
- If an ad blocker blocks GoatCounter (`gc.zgo.at`), that visitor is not counted, so the numbers are a floor.
