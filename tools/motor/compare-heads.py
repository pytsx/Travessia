"""Fixed checkpoints. No optimizer access to the diagnostic split."""
import json
import os
import subprocess
from pathlib import Path
from learning import SEED, ASSETS, JOINT

out = Path(os.environ.get("OUT", "dist/research/ablation"))
out.mkdir(parents=True, exist_ok=True)
p = json.loads((ASSETS / "responsive.json").read_text())
w, z = p["weights"], SEED["weights"]
options = {"reference": None, "zero": SEED, "cadence": dict(p, weights=z[:JOINT]+w[JOINT:]),
           "joints": dict(p, weights=w[:JOINT]+z[JOINT:]), "both": p}
job = dict(split="blind", indices=[20004+373*i for i in range(48)], policies=list(options.values()))
runner = subprocess.run(["node", "tools/motor/rollouts.mjs"], input=json.dumps(job)+"\n",
                        env=dict(os.environ, OUT=str(out)), stdout=subprocess.PIPE, text=True, check=True)
r = json.loads(runner.stdout)
r["names"] = list(options)
(out / "results.json").write_text(json.dumps(r, separators=(",", ":"))+"\n")
fields = ["returnTick", "fullMm", "mm", "strict", "post", "impacts", "head", "spin", "slip", "features"]
for a, b in zip(*r["results"][:2]):
    assert all(a[k] == b[k] for k in fields), (a["seed"], [k for k in fields if a[k] != b[k]])
for name, batch in zip(options, r["results"]):
    print(name, len(batch), sum(x["strict"] for x in batch), sum(x["pass"] for x in batch),
          sum(x["post"] >= 120 for x in batch))
