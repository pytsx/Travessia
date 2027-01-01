"""Summarize saved paired receipts. This file never imports the optimizer."""
import csv
import gzip
import json
import os
from pathlib import Path
from statistics import mean, median

root = Path(os.environ.get("REPORT", "dist/r5"))
panels = ["historical", "outside", "fresh", "shift"]
arms = ["base", "responsive", "recovery", "rescue"]
out = root / "report"
out.mkdir(parents=True, exist_ok=True)


def paired(base, rows):
    assert len(base) == len(rows) == 48
    assert all(r["finite"] and not r["fallback"] and r["split"] == "blind" and r["ticks"] == 900 for r in rows)
    hits = [(a, r) for a, r in zip(base, rows) if r["requested"]]
    returned = lambda r: r["returnTick"] is not None
    changed = [(a, r) for a, r in hits if r["active"]]
    matched = [(a, r) for a, r in changed if "shape" in a and "shape" in r]
    # Use the same three unseen human takes on both sides. Never score a
    # failed attempt as a short, cheap, exceptionally human movement.
    shape = lambda r: mean(r["shape"].values())*180/3.141592653589793
    effect = [shape(r)-shape(a) for a, r in matched]
    metrics = dict(attempts=len(hits), affected=len(changed), returned=sum(map(returned, (r for _, r in hits))),
                   won=[r["seed"] for a, r in hits if not returned(a) and returned(r)],
                   lost=[r["seed"] for a, r in hits if returned(a) and not returned(r)],
                   accepted=sum(r["impacts"] == r["requested"] for _, r in hits),
                   resumed=sum(returned(r) and r["post"] >= 120 for _, r in hits),
                   rise=sum(r["pass"] for _, r in hits), strict=sum(r["strict"] for _, r in hits),
                   unforced=sum(r["strict"] for r in rows if not r["requested"]),
                   earlier=sum(r.get("peakFrame", {}).get("stage") == "balance" for _, r in hits),
                   shapePairs=len(effect), meanDeltaDeg=mean(effect) if effect else None,
                   frameMs=median(r["ms"]/r["ticks"] for r in rows))
    for key in ("fullMm", "mm", "head", "slip", "spin", "effort", "assistance"):
        metrics[key] = mean(r[key] for _, r in hits)
    return metrics


def field(arm):
    data = {}
    for path in sorted((root/("field-"+arm)).glob("*.json.gz")):
        with gzip.open(path) as f:
            payload = json.load(f)
        r, frames = payload["summary"], payload["rows"]
        assert len(frames) == 1020 and all(v["kcc"] <= 1 for v in frames)
        assert not any(v.get("joints") and (v["kcc"] or v["owner"] != "rapier") for v in frames)
        assert max(v.get("impacts", 0) for v in frames) == len(r["shots"])
        assert all(v.get("policy", r["policy"]) == r["policy"] for v in frames)
        r["walking"] = sum(v["j"] > r.get("back", 1020) and v.get("owner") == "kcc" and
                           v["moving"] > .1 and v["kcc"] == 1 for v in frames)
        r["accepted"] = r.get("back") is not None and r["mm"] is not None and r["mm"] <= 4 and r["walking"] >= 120
        r["strict"] = r["accepted"] and r["fullMm"] <= 4
        r.pop("patrol", None)
        data[r["name"]] = r
    assert len(data) == 9
    return data


summary = {}
matrix = []
for panel in panels:
    baseline = None
    for arm in arms:
        name = panel+"-"+arm+".json"
        paths = list(root.glob("*/"+name))
        if not paths:
            if os.environ.get("PARTIAL"):
                continue
            raise FileNotFoundError(name)
        assert len(paths) == 1
        batch = json.loads(paths[0].read_text())
        if arm == "base":
            baseline = batch
        assert baseline["scenarios"] == batch["scenarios"]
        item = paired(baseline["rows"], batch["rows"])
        item.update(parity=batch["parity"])
        summary.setdefault(panel, {})[arm] = item
        print(panel, arm, *(item[k] for k in ("returned", "resumed", "rise", "strict", "won", "lost", "shapePairs", "meanDeltaDeg")))
        for i, r in enumerate(batch["rows"]):
            assert r["seed"] == batch["scenarios"][i]["seed"]
            matrix.append(dict(panel=panel, number=i+1, arm=arm, **{k:r[k] for k in (
                "seed", "kind", "requested", "impacts", "active", "returnTick", "post", "mm", "fullMm", "pass",
                "strict", "head", "slip", "spin", "assistance", "finite", "fallback")},
                peakStage=r.get("peakFrame", {}).get("stage"), **{k:r.get("shape", {}).get(k) for k in ("140_02", "140_04", "140_09")}))
with (out/"episodes.csv").open("w", newline="") as fh:
    writer = csv.DictWriter(fh, fieldnames=list(matrix[0]))
    writer.writeheader()
    writer.writerows(matrix)
(out/"panels.json").write_text(json.dumps(summary, indent=2)+"\n")
game = {}
for arm in arms + ["pilot"]:
    if not (root/("field-"+arm)).exists() and os.environ.get("PARTIAL"):
        continue
    game[arm] = field(arm)
    rows = list(game[arm].values())
    print("Divina", arm, sum("back" in r for r in rows), sum(r["walking"] >= 120 for r in rows),
          sum(r["accepted"] for r in rows), sum(r["strict"] for r in rows))
(out/"game.json").write_text(json.dumps(game, indent=2)+"\n")
