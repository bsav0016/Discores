# Filling in course websites from map data

A one-off (repeatable) way to put a website next to many courses without any AI: OpenStreetMap and Overture Maps often list a `website` for a place, and the course import never kept it. These scripts read it, **check the page**, and send what passes through `submit_course_research()` (see `docs/COURSE_RESEARCH.md`). The database still decides what is shown.

Run each step from an empty scratch folder (the scripts read and write small JSON files in the current folder, which contain the course list and must not be committed). Needs Python 3 and, for Overture, `pip install duckdb`.

| Step | Command | Writes |
| --- | --- | --- |
| 1 | `SUPABASE_ACCESS_TOKEN=... python <repo>/supabase/research/export-candidates.py` | `candidates.json`: id, name, town and source ids of the OSM and Overture courses (read only; the source ids are not public) |
| 2 | `python <repo>/supabase/research/osm-websites.py` | `osm_sites.json`: the `website` tag of each OSM element, from the public Overpass API (polite: 150 ids per request, 3 s apart) |
| 3 | `python <repo>/supabase/research/overture-websites.py 2026-11-18.0` | `overture_sites.json`: the `websites` of each Overture place. Use a release that still exists (`https://overturemaps-us-west-2.s3.amazonaws.com/?prefix=release/&delimiter=/`; old ones are removed); the place ids are stable across releases. Takes about five minutes. |
| 4 | `python <repo>/supabase/research/check-websites.py [limit]` | `checked.json` (every decision with its reason) and `verified.json` (the findings to send) |
| 5 | `python <repo>/supabase/research/submit-findings.py verified.json` | sends them in batches of 50 and prints how many were accepted or pending |

## What step 4 checks

A listed website becomes a finding only if all of this is true:
- It is not a directory, social page or shortener (facebook, instagram, UDisc, DGCourseReview, discgolfmetrix, google, yelp and so on, see `BLOCK`), and not a site that is the listed website of courses in three or more different places (a directory by another name).
- It loads over **https** (an `http` address is retried as https; one that redirects back to plain http is dropped), its `robots.txt` does not forbid a visit, and it is an HTML page. One request per page, one at a time per site, with a user agent that says who is asking; only the page itself, nothing is crawled.
- The page text **names the course** (at least 60% of the distinctive words of its name; "disc", "golf", "park" and similar do not count) **and** mentions the town or disc golf.

A page that passes is sent as `authoritative: true` with that page as its source, because it is a page about this course that is not a known directory: the course's own site, its park's or city's, or a club's. That is a judgement, not a proof: a few wrong ones can get through (for example a directory not on the list). Look at what was accepted (`docs/COURSE_RESEARCH.md`, "Looking at it and fixing mistakes") and add the host to `BLOCK` or reject the row.

Data credit: OpenStreetMap contributors (ODbL) and Overture Maps Foundation (CDLA Permissive 2.0, with Foursquare rows under Apache 2.0). The site's footer already credits them. Foursquare's own dataset is not read here (it needs an account token); the Foursquare-sourced courses are left for the nightly routine.

## Pars from OpenStreetMap

`osm-pars.py` reads the pars that volunteers tagged on disc golf holes (`disc_golf=hole` with `par` or `disc_golf:par`, about 6,100 holes worldwide on 2026-12-03) from the public Overpass API, groups the holes into courses (each within 450 m of another, numbered exactly 1..N), matches each group to one of our courses by position (one course clearly nearest, no other group wanting it, no players' confirmed pars, no researched pars yet) and writes `findings.json` for `submit-findings.py`. Groups that are half mapped, two courses together, all par 3 (what Discores already assumes) or ambiguous are counted and skipped. Needs `SUPABASE_ACCESS_TOKEN` (reads the course positions); `--cached` reuses `osm_holes.json`. The first run (2026-12-03) wrote 120 findings, 34 of them US, all sent. The source links on the pars point at the OpenStreetMap ways; credit is already on the site and in the app (ODbL). The Overpass server is for light use: run it once in a while, not on a schedule.
