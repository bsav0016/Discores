"""Reads the website tag of each OSM-sourced course from OpenStreetMap through the public Overpass API. Writes osm_sites.json: {"node/123": website}."""
import json, time, urllib.request, urllib.parse

cands = json.load(open("candidates.json"))
by_type = {"node": [], "way": [], "relation": []}
for c in cands:
    if c["osm_id"]:
        t, i = c["osm_id"].split("/")
        by_type[t].append(i)
print({k: len(v) for k, v in by_type.items()}, flush=True)

out = {}
UA = "DiscoresCourseCheck/1.0 (contact: savidgeapps@gmail.com)"
for t, ids in by_type.items():
    for n in range(0, len(ids), 150):
        chunk = ids[n:n + 150]
        query = f"[out:json][timeout:90];{t}(id:{','.join(chunk)});out tags;"
        for attempt in range(3):
            try:
                req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": UA})
                data = json.load(urllib.request.urlopen(req, timeout=120))
                break
            except Exception as e:
                print("retry", t, n, str(e)[:80], flush=True)
                time.sleep(15)
        else:
            continue
        for el in data.get("elements", []):
            tags = el.get("tags", {})
            site = tags.get("website") or tags.get("contact:website") or tags.get("url")
            out[f"{t}/{el['id']}"] = site
        print(t, n, len(data.get("elements", [])), flush=True)
        time.sleep(3)
json.dump(out, open("osm_sites.json", "w"))
print("elements:", len(out), "with a website:", sum(1 for v in out.values() if v), flush=True)
