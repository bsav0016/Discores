"""Step 1: list the courses that came from OpenStreetMap or Overture, with their source ids, into candidates.json (in the current folder).
Needs SUPABASE_ACCESS_TOKEN (a personal access token; the ids are not public through the API).  Read only."""
import json, os, urllib.request

REF = "ygewircfvsadazpwxquv"
token = os.environ["SUPABASE_ACCESS_TOKEN"]
query = "select id, name, area, osm_id, overture_id from courses where source in ('overture','osm') order by id"
req = urllib.request.Request(
    f"https://api.supabase.com/v1/projects/{REF}/database/query", data=json.dumps({"query": query}).encode(),
    headers={"Authorization": "Bearer " + token, "Content-Type": "application/json", "User-Agent": "discores-research/1.0"})
rows = json.load(urllib.request.urlopen(req, timeout=120))
json.dump(rows, open("candidates.json", "w"))
print(len(rows), "courses written to candidates.json")
