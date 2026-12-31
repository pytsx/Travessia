"""The evaluation runner never submits these cases or motions to a round."""
import json
import os
import subprocess
import sys
from pathlib import Path
from learning import ASSETS, predict, check_policy

out = Path(os.environ.get("OUT", "dist/r5/eval"))
out.mkdir(exist_ok=True, parents=True)
test = json.loads((ASSETS / "rise-test.json").read_text())
assert [c["id"] for c in test["clips"]] == ["140_02", "140_04", "140_09"]


def alignment(frames, ref):
    """Mean absolute angular deviation. Compare the same normalized
    fraction of a rise, preserving pauses and counting failed retries."""
    def at(seq, j):
        return seq[round(j*(len(seq)-1)/59)]
    return sum(abs(u-v) for i in range(60) for u, v in
               zip(at(frames, i)["angles"], at(ref, i)))/(60*4)


def evaluate(arm, split):
    policy = None if arm == "base" else json.loads((ASSETS/(arm+".json")).read_text())
    if policy:
        check_policy(policy)
    # Re-run the R4 panel and a second, unseen morphology/terrain panel.
    js = """import {benchmark} from './studio/motor/conditions.js'
          console.log(JSON.stringify(Array.from({length:48},(_,i)=>benchmark(process.argv[1],i))))"""
    cases = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js, split]))
    req = dict(cases=cases, policies=[policy], trace=bool(policy), diagnose=True)
    runner.stdin.write(json.dumps(req)+"\n")
    runner.stdin.flush()
    batch = json.loads(runner.stdout.readline())
    rows = batch.pop("results")[0]
    error, checked, roles = 0, 0, set()
    for r in rows:
        assert r["finite"] and not r["fallback"]
        for m in r.pop("samples", []):
            y = predict(policy["weights"], m)
            error = max(error, *(abs(m[k]-v) for k, v in y.items()))
            checked += 1
            roles.add(m["role"])
        if r["anatomy"] and r["returnTick"] is not None:
            r["shape"] = {c["id"]: alignment(r["anatomy"], c["frames"]) for c in test["clips"]}
    assert error <= 1e-12 and (not policy or checked >= 100)
    batch.update(rows=rows, policy=policy, parity=dict(count=checked, maxError=error, roles=sorted(roles)))
    (out/(split+"-"+arm+".json")).write_text(json.dumps(batch, allow_nan=False, separators=(",", ":"))+"\n")
    impact = [r for r in rows if r["requested"]]
    print(arm, split, len(impact), [sum(r[k] for r in impact) for k in ("pass", "strict")],
          sum(r["returnTick"] is not None for r in impact), batch["parity"], flush=True)


runner = subprocess.Popen(["node", "tools/motor/rollouts.mjs"], env=dict(os.environ, OUT=str(out)),
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
try:
    for arm in sys.argv[1:] or ["base", "responsive", "recovery", "rescue"]:
        for split in os.environ.get("PANELS", "historical outside fresh shift").split():
            evaluate(arm, split)
finally:
    runner.stdin.close()
    runner.wait()
