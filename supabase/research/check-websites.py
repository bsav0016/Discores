"""Checks the websites that map data lists for courses: the page must load over https, allow our request, and name the course and its town.
Usage: python website_check.py [limit]   -> writes verified.json (findings to submit) and checked.json (every decision, with the reason)."""
import json, re, ssl, sys, threading, time, urllib.parse, urllib.request, urllib.robotparser, html
from concurrent.futures import ThreadPoolExecutor

UA = "DiscoresCourseCheck/1.0 (contact: savidgeapps@gmail.com)"
limit = int(sys.argv[1]) if len(sys.argv) > 1 else None
cands = json.load(open("candidates.json"))
osm = json.load(open("osm_sites.json"))
try:
    overture = json.load(open("overture_sites.json"))
except FileNotFoundError:
    overture = {}

# Directories, social pages and shorteners: not a course's own or its park's site.
BLOCK = ("facebook.com", "fb.com", "instagram.com", "twitter.com", "x.com", "tiktok.com", "youtube.com", "youtu.be", "linktr.ee", "google.", "goo.gl",
         "bit.ly", "yelp.com", "tripadvisor.", "alltrails.com", "mapquest.com", "foursquare.com", "udisc.com", "dgcoursereview.com", "discgolfscene.com",
         "discgolfmetrix.com", "discgolf.me", "discgolfpark.com", "discgolfbanor.se", "discgolfzon.se", "navmapi.com", "wikipedia.org", "wikimapia.org", "openstreetmap.org", "maps.apple.com", "bing.com", "yellowpages.com", "nextdoor.com", "meetup.com", "eventbrite.")
GENERIC = {"disc", "disk", "golf", "course", "park", "dgc", "the", "at", "of", "and", "trail", "complex", "frisbee", "frolf", "course", "recreation", "area",
           "public", "new", "old", "north", "south", "east", "west", "course", "dg", "pro", "amateur", "a", "an", "in", "on"}


def pick_site(c):
    site = None
    src = None
    if c["osm_id"] and osm.get(c["osm_id"]):
        site, src = osm[c["osm_id"]], "OpenStreetMap"
    elif c["overture_id"] and overture.get(c["overture_id"]):
        site, src = overture[c["overture_id"]][0], "Overture Maps"
    return site, src


def normalize(url):
    url = (url or "").strip().strip(";").split(";")[0].strip()
    if not url:
        return None
    if not re.match(r"^[a-z]+://", url, re.I):
        url = "https://" + url
    p = urllib.parse.urlsplit(url)
    if p.scheme.lower() not in ("http", "https") or not p.hostname:
        return None
    host = p.hostname.lower()
    if any(host == b.rstrip(".") or host.endswith("." + b.rstrip(".")) or (b.endswith(".") and b in host + ".") or host.endswith(b) for b in BLOCK):
        return None
    return urllib.parse.urlunsplit(("https", p.netloc, p.path or "/", "", ""))


ctx = ssl.create_default_context()
host_locks, robots = {}, {}
glock = threading.Lock()


def host_lock(host):
    with glock:
        return host_locks.setdefault(host, threading.Lock())


def allowed(url):
    p = urllib.parse.urlsplit(url)
    host = p.netloc
    with glock:
        rp = robots.get(host)
    if rp is None:
        rp = urllib.robotparser.RobotFileParser()
        try:
            req = urllib.request.Request(f"https://{host}/robots.txt", headers={"User-Agent": UA})
            body = urllib.request.urlopen(req, timeout=8, context=ctx).read(200000).decode("utf-8", "ignore")
            rp.parse(body.splitlines())
        except Exception:
            rp.parse([])  # no robots.txt: allowed
        with glock:
            robots[host] = rp
    return rp.can_fetch(UA, url)


cache = {}


def fetch(url):
    if url in cache:
        return cache[url]
    host = urllib.parse.urlsplit(url).netloc
    result = {"ok": False, "why": ""}
    with host_lock(host):
        try:
            if not allowed(url):
                result["why"] = "robots.txt disallows"
            else:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
                r = urllib.request.urlopen(req, timeout=12, context=ctx)
                final = r.geturl()
                ctype = r.headers.get("Content-Type", "")
                if not final.startswith("https://"):
                    result["why"] = "redirects to plain http"
                elif "html" not in ctype:
                    result["why"] = f"not a web page ({ctype[:30]})"
                else:
                    body = r.read(400000).decode(r.headers.get_content_charset() or "utf-8", "ignore")
                    result = {"ok": True, "final": urllib.parse.urlunsplit(urllib.parse.urlsplit(final)[:3] + ("", "")), "text": body}
        except Exception as e:
            result["why"] = f"{type(e).__name__}: {str(e)[:60]}"
        time.sleep(0.8)
    cache[url] = result
    return result


def words(s):
    return re.findall(r"[a-z0-9]+", s.lower())


def text_of(body):
    body = re.sub(r"(?is)<(script|style|noscript).*?</\1>", " ", body)
    return html.unescape(re.sub(r"<[^>]+>", " ", body)).lower()


def verdict(c, page):
    text = text_of(page["text"])
    name_tokens = [w for w in words(c["name"]) if w not in GENERIC and len(w) >= 3]
    town = (c["area"] or "").split(",")[0].strip().lower() if c["area"] and "," in c["area"] else ""
    if not name_tokens:
        return False, "name has no distinctive word"
    hit = [w for w in name_tokens if w in text]
    if len(hit) < max(1, -(-len(name_tokens) * 6 // 10)):
        return False, f"page does not name the course ({len(hit)}/{len(name_tokens)} words)"
    discgolf = bool(re.search(r"disc\s*golf|disk\s*golf|frisbee\s*golf|\bdgc\b|\bfrolf\b", text))
    if town and town not in text and not discgolf:
        return False, "page names neither the town nor disc golf"
    if not discgolf and not town:
        return False, "no town and no disc golf on the page"
    return True, f"names the course ({len(hit)}/{len(name_tokens)} words)" + (", the town" if town and town in text else "") + (", disc golf" if discgolf else "")


work = []
for c in cands:
    site, src = pick_site(c)
    if not site:
        continue
    url = normalize(site)
    work.append((c, url, src, site))
if limit:
    work = work[:limit]
print("courses with a listed website:", len(work), flush=True)

# A site that is the listed website of courses in three or more different places is a directory, not a course's own or its park's site.
areas_by_host = {}
for c, url, src, raw in work:
    if url:
        areas_by_host.setdefault(urllib.parse.urlsplit(url).netloc.lower(), set()).add((c["area"] or "").lower())
DIRECTORY_HOSTS = {h for h, areas in areas_by_host.items() if len(areas) >= 3}
print("hosts treated as directories:", sorted(DIRECTORY_HOSTS)[:12], len(DIRECTORY_HOSTS), flush=True)


def one(item):
    c, url, src, raw = item
    rec = {"course_id": c["id"], "name": c["name"], "area": c["area"], "listed": raw, "source": src}
    if not url:
        rec.update(ok=False, why="a directory, social page or unusable address")
        return rec
    if urllib.parse.urlsplit(url).netloc.lower() in DIRECTORY_HOSTS:
        rec.update(ok=False, why="a site that lists courses in several places (a directory)")
        return rec
    page = fetch(url)
    if not page["ok"]:
        rec.update(ok=False, why=page["why"])
        return rec
    ok, why = verdict(c, page)
    rec.update(ok=ok, why=why, final=page["final"])
    return rec


with ThreadPoolExecutor(max_workers=12) as pool:
    checked = list(pool.map(one, work))
json.dump(checked, open("checked.json", "w"), indent=1)
good = [r for r in checked if r["ok"]]
findings = [{"course_id": r["course_id"], "kind": "website", "url": r["final"], "authoritative": True, "source_urls": [r["final"]],
             "note": f"Website field from {r['source']}; the page was fetched and {r['why']}."[:300]} for r in good]
json.dump(findings, open("verified.json", "w"), indent=1)
from collections import Counter
print("verified:", len(good), "of", len(checked), flush=True)
print(Counter(re.sub(r"\(.*", "", r["why"]).strip()[:50] for r in checked if not r["ok"]).most_common(8))
