"""Reads the website of each Overture-sourced course from the Overture places dataset (public bucket). Writes overture_sites.json: {overture id: [websites]}."""
import json, sys, time
import duckdb

release = sys.argv[1] if len(sys.argv) > 1 else "2026-09-23.1"
cands = json.load(open("candidates.json"))
ids = [c["overture_id"] for c in cands if c["overture_id"] and not c["overture_id"].startswith("fsq:")]
print("ids:", len(ids), "release:", release, flush=True)

con = duckdb.connect()
con.execute("install httpfs; load httpfs; set s3_region='us-west-2';")
con.execute("create temp table want(id varchar)")
con.executemany("insert into want values (?)", [(i,) for i in ids])
t = time.time()
rows = con.execute(f"""
  select p.id, p.websites
  from read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*', hive_partitioning=1) p
  join want w on w.id = p.id
""").fetchall()
print("matched:", len(rows), "in", round(time.time() - t), "s", flush=True)
out = {r[0]: list(r[1] or []) for r in rows}
json.dump(out, open("overture_sites.json", "w"))
print("with a website:", sum(1 for v in out.values() if v), flush=True)
