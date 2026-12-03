"""Reads the pars that OpenStreetMap volunteers tagged on disc golf holes (disc_golf=hole with par or disc_golf:par) from the
public Overpass API, groups the holes into courses, matches each course to one of ours by position, and writes findings.json
(pars findings for submit-findings.py). Nothing is sent by this script. Run it from an empty scratch folder.

  SUPABASE_ACCESS_TOKEN=... python <repo>/supabase/research/osm-pars.py [--cached]     (--cached reuses osm_holes.json)

A set of holes becomes a finding only if all of this is true (everything else is counted and skipped, never guessed):
  * the holes are one group (each within 450 m of another) and their numbers (ref) are exactly 1..N with no gap and no repeat,
    6 <= N <= 36, and every par is a whole number from 2 to 6: a half-mapped course, or two courses mapped together, is skipped;
  * the pars are not all 3, because that is what Discores already assumes for a course with no information;
  * exactly one of our courses lies near the group (nearest within 250 m and the next one 600 m or more away, or the only one
    within the group's reach), and no other group wants the same course;
  * the course has no researched pars yet and players have not confirmed its pars.
Data credit: OpenStreetMap contributors (ODbL), already credited on the site and in the app."""
import json, math, os, sys, time, urllib.parse, urllib.request
from collections import defaultdict

REF = "ygewircfvsadazpwxquv"
UA = "DiscoresCourseCheck/1.0 (contact: savidgeapps@gmail.com)"
LINK_M = 450          # holes closer than this are the same course
NEAR_M = 250          # a course this close to the group's centre is the course
FAR_M = 600           # and any other course must be at least this far
REACH_M = 1500        # never look further than this from the centre


def meters(a, b):
    r = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def fetch_holes():
    query = ('[out:json][timeout:180];(way["disc_golf"="hole"]["par"];way["disc_golf"="hole"]["disc_golf:par"];);out tags center;')
    for attempt in range(5):
        try:
            req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": UA})
            return json.load(urllib.request.urlopen(req, timeout=240))["elements"]
        except Exception as e:
            print("retry", attempt, str(e)[:80], flush=True)
            time.sleep(30 * (attempt + 1))
    raise SystemExit("Overpass did not answer")


def our_courses():
    token = os.environ["SUPABASE_ACCESS_TOKEN"]
    q = ("select c.id, c.name, c.area, (c.exact_location)[0] as lon, (c.exact_location)[1] as lat, "
         "exists(select 1 from course_research r where r.course_id = c.id and r.kind = 'pars') as has_pars, "
         "exists(select 1 from course_layouts l where l.course_id = c.id and l.verified) as verified "
         "from courses c where c.exact_location is not null")
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF}/database/query", data=json.dumps({"query": q}).encode(),
                                 headers={"Authorization": "Bearer " + token, "Content-Type": "application/json", "User-Agent": "discores-research/1.0"})
    return json.load(urllib.request.urlopen(req, timeout=120))


def parse_hole(el):
    tags = el.get("tags", {})
    c = el.get("center")
    if not c:
        return None
    par = tags.get("par") or tags.get("disc_golf:par")
    ref = tags.get("ref", "")
    if not (par and par.isdigit() and 2 <= int(par) <= 6 and ref.isdigit() and int(ref) >= 1):
        return {"bad": True, "pos": (c["lat"], c["lon"]), "way": el["id"]}
    return {"way": el["id"], "pos": (c["lat"], c["lon"]), "par": int(par), "ref": int(ref)}


def groups(holes):
    """Single-linkage groups of holes within LINK_M of each other (union-find over a grid, so it stays fast)."""
    parent = list(range(len(holes)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    cell = 0.01   # about 1.1 km of latitude
    grid = defaultdict(list)
    for i, h in enumerate(holes):
        grid[(int(h["pos"][0] / cell), int(h["pos"][1] / cell))].append(i)
    for i, h in enumerate(holes):
        cx, cy = int(h["pos"][0] / cell), int(h["pos"][1] / cell)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((cx + dx, cy + dy), []):
                    if j > i and meters(h["pos"], holes[j]["pos"]) <= LINK_M:
                        parent[find(i)] = find(j)
    out = defaultdict(list)
    for i in range(len(holes)):
        out[find(i)].append(holes[i])
    return list(out.values())


def main():
    cached = "--cached" in sys.argv
    if cached and os.path.exists("osm_holes.json"):
        elements = json.load(open("osm_holes.json"))
    else:
        elements = fetch_holes()
        json.dump(elements, open("osm_holes.json", "w"))
    print("hole ways with a par tag:", len(elements), flush=True)
    parsed = [h for h in (parse_hole(e) for e in elements) if h]
    courses = our_courses()
    print("our courses with a position:", len(courses), flush=True)

    stats = defaultdict(int)
    wants = defaultdict(list)   # course id -> [(group, distance)]
    for g in groups(parsed):
        if any(h.get("bad") for h in g):
            stats["group has a hole with no usable number or par"] += 1
            continue
        refs = sorted(h["ref"] for h in g)
        n = len(g)
        if refs != list(range(1, n + 1)):
            stats["numbers have a gap or a repeat (half mapped, or two courses together)"] += 1
            continue
        if not 6 <= n <= 36:
            stats["fewer than 6 holes or more than 36"] += 1
            continue
        pars = [h["par"] for h in sorted(g, key=lambda h: h["ref"])]
        if all(p == 3 for p in pars):
            stats["all par 3 (what Discores already assumes)"] += 1
            continue
        lat = sum(h["pos"][0] for h in g) / n
        lon = sum(h["pos"][1] for h in g) / n
        spread = max(meters((lat, lon), h["pos"]) for h in g)
        reach = min(REACH_M, spread + 400)
        near = sorted(((meters((lat, lon), (c["lat"], c["lon"])), c) for c in courses), key=lambda t: t[0])
        near = [t for t in near if t[0] <= reach]
        if not near:
            stats["no course of ours nearby"] += 1
            continue
        if len(near) > 1 and not (near[0][0] <= NEAR_M and near[1][0] >= FAR_M):
            stats["more than one course of ours nearby (ambiguous)"] += 1
            continue
        d, c = near[0]
        wants[c["id"]].append((g, pars, d, c))

    findings, sample = [], []
    for cid, lst in wants.items():
        if len(lst) > 1:
            stats["two groups want the same course"] += 1
            continue
        g, pars, d, c = lst[0]
        if c["verified"]:
            stats["players already confirmed this course's pars"] += 1
            continue
        if c["has_pars"]:
            stats["course already has researched pars"] += 1
            continue
        ways = [str(h["way"]) for h in sorted(g, key=lambda h: h["ref"])][:5]
        findings.append({
            "course_id": cid, "kind": "pars", "pars": pars, "authoritative": False,
            "source_urls": [f"https://www.openstreetmap.org/way/{w}" for w in ways],
            "note": f"OpenStreetMap: {len(pars)} holes mapped with par tags {int(d)} m from this course (volunteer-mapped).",
        })
        sample.append((c["name"], c["area"], len(pars), int(d), "".join(map(str, pars))))
    json.dump(findings, open("findings.json", "w"))
    print()
    for k, v in sorted(stats.items(), key=lambda kv: -kv[1]):
        print(f"{v:5d}  skipped: {k}")
    print(f"{len(findings):5d}  findings written to findings.json")
    for row in sample[:20]:
        print("  ", row)


if __name__ == "__main__":
    main()
