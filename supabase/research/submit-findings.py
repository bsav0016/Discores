"""Step 5: sends a findings file (a list of findings, see docs/COURSE_RESEARCH.md) to submit_course_research() in batches of 50.
Needs the research key in ~/.discores-research-key. Prints how many were accepted or pending and the first errors."""
import json, os, sys, urllib.request
eas = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "app", "eas.json")))["build"]["production"]["env"]
URL = eas["EXPO_PUBLIC_SUPABASE_URL"].rstrip("/"); ANON = eas["EXPO_PUBLIC_SUPABASE_ANON_KEY"]
KEY = open(os.path.expanduser("~/.discores-research-key")).read().strip()
findings = json.load(open(sys.argv[1]))
from collections import Counter
tally = Counter(); errors = []
for i in range(0, len(findings), 50):
    batch = findings[i:i + 50]
    req = urllib.request.Request(f"{URL}/rest/v1/rpc/submit_course_research", data=json.dumps({"p_key": KEY, "p_items": batch}).encode(),
        headers={"apikey": ANON, "Authorization": "Bearer " + ANON, "Content-Type": "application/json"})
    res = json.load(urllib.request.urlopen(req, timeout=120))
    for r in res:
        tally[r.get("status") or ("error" if "error" in r else r.get("result", "?"))] += 1
        if "error" in r: errors.append(r)
print(dict(tally)); print(errors[:5])
