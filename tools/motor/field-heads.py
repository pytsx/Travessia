"""Use the exact same JS/Rapier path to isolate each head on the nine visits."""
import json
import os
import subprocess
from pathlib import Path
from learning import ASSETS, SEED, JOINT

out = Path(os.environ.get("OUT", "dist/research/ablation"))
out.mkdir(parents=True, exist_ok=True)
policy = json.loads((ASSETS / "responsive.json").read_text())
w, z = policy["weights"], SEED["weights"]
for name, weights in (("cadence", z[:JOINT]+w[JOINT:]), ("joints", w[:JOINT]+z[JOINT:])):
    path = out / (name+".json")
    path.write_text(json.dumps(dict(policy, weights=weights)))
    for visits in ("0", "1"):
        env = dict(os.environ, MOTOR=str(path), OUT=str(out / (name+visits)), TRANSFER_VISITS=visits)
        with (out / (name+visits+".log")).open("w") as stream:
            subprocess.run(["node", "tools/body-campaign/run-field.mjs"], env=env, stdout=stream, check=True)
