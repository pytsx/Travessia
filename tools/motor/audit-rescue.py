"""Replay all changed handoffs once for diagnosis, without optimizing."""
import json
import os
import subprocess
from pathlib import Path

root = Path(os.environ.get("REPORT", "dist/r5"))
policy = json.loads(Path("docs/articulated/neural/rescue.json").read_text())
out = root/"report"
out.mkdir(parents=True, exist_ok=True)


def load(name):
    path, = root.glob("*/"+name+".json")
    return json.loads(path.read_text())


def compare(r):
    return {k:v for k, v in r.items() if k not in ("ms", "samples", "shape")}


rows, cases, meta = [], [], []
inactive = 0
for panel in ("fresh", "shift", "historical", "outside"):
    base, test = (load(panel+"-"+k) for k in ("base", "rescue"))
    assert base["scenarios"] == test["scenarios"] and test["policy"] == policy
    for i, (a, b) in enumerate(zip(base["rows"], test["rows"])):
        if not b["active"]:
            assert compare(a) == compare(b)
            inactive += 1
        if (a["returnTick"] is None) != (b["returnTick"] is None):
            rows.append(b)
            cases.append(test["scenarios"][i])
            meta.append(dict(panel=panel, case=i+1, seed=b["seed"], before=a["returnTick"], after=b["returnTick"]))
assert rows
request = dict(policies=[policy], cases=cases, trace=True, diagnose=True)
runner = subprocess.run(["node", "tools/motor/rollouts.mjs"], env=dict(os.environ, OUT=str(root/"audit")),
                        input=json.dumps(request)+"\n", stdout=subprocess.PIPE, text=True, check=True)
trials = json.loads(runner.stdout)["results"][0]
assert len(trials) == len(rows)
for r, q, item in zip(rows, trials, meta):
    assert compare(r) == compare(q), [k for k, v in compare(r).items() if q.get(k) != v]
    first = min(m["t"] for m in q["samples"])
    item.update(first=first, peak=r["peakTick"], mm=r["mm"], fullMm=r["fullMm"],
                peakBeforeFirst=r["peakTick"] < first, post=r["post"])
    print(item)
(out/"audit.json").write_text(json.dumps(dict(identicalWithoutIntervention=inactive, changed=meta), indent=2)+"\n")
