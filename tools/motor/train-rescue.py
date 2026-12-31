"""Continual update on the R5 experience pool. Recheck every retained win."""
import json
import os
import random
import subprocess
import time
from pathlib import Path
from learning import ASSETS, RESCUE, CMU, start, finish
from recovery import RISE

out = Path(os.environ.get("OUT", "dist/r5/rescue"))
out.mkdir(exist_ok=True, parents=True)
runner = subprocess.Popen(["node", "tools/motor/rollouts.mjs"], env=dict(os.environ, OUT=str(out)),
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)


def run(cases, policies, trace=False):
    runner.stdin.write(json.dumps(dict(cases=cases, policies=policies, trace=trace))+"\n")
    runner.stdin.flush()
    return json.loads(runner.stdout.readline())["results"]


def save(key, data):
    (out/(key+".json")).write_text(json.dumps(data, separators=(",", ":"), allow_nan=False)+"\n")


def train():
    pool = json.loads(Path("dist/r5/train/pool.json").read_text())
    assert all(s["split"] == "train" for s in pool["scenarios"])
    # Transfer the R5 joint network, without transferring R5's activation rule.
    parent = json.loads((ASSETS/"recovery.json").read_text())
    p = dict(parent, contract=RESCUE, generation=0)
    save("origin", p)
    rng = random.Random(691)
    started, cpu, history = time.perf_counter(), 0., []
    inflight = pool["scenarios"]
    all_rows = run(inflight, [p], True)[0]
    eligible = [(c, r) for c, r in zip(inflight, all_rows) if r["active"]]
    print("Eligible:", [(s["seed"], r["returnTick"]) for s, r in eligible], flush=True)
    cases = [s for s, r in eligible]
    rows = [r for s, r in eligible]
    assert 0 < len(cases) <= len(inflight)
    episodes = len(inflight)
    for g in range(8):
        payload = dict(policy=p, scenarios=cases, episodes=rows, seed=rng.randrange(1, 99999), reviews=[],
                       references=CMU, rise=RISE, objective="contact", parent=p["generation"])
        t = time.perf_counter()
        plan = start(payload, max_cases=len(inflight))
        cpu += time.perf_counter()-t
        # The incumbent's immutable rollouts are replay receipts for that same
        # policy and set of initial states. Keep all successful cases in scope.
        trials = [rows, *run(cases, plan["options"][1:], True)]
        episodes += 2*len(cases)
        results = [[{k: v for k, v in row.items() if k != "samples"} for row in batch] for batch in trials]
        t = time.perf_counter()
        result = finish(payload, plan, results)
        cpu += time.perf_counter()-t
        p, rows = result["policy"], trials[result["best"]]
        result.pop("probes")
        history.append(result)
        save("policy", p)
        save("rounds", history)
        save("cost", dict(seconds=time.perf_counter()-started, pythonSeconds=cpu, episodes=episodes))
        print(g+1, result["best"], result["tiers"], "v", p["generation"], flush=True)


try:
    train()
finally:
    runner.stdin.close()
    runner.wait()
