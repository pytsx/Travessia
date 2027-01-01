"""Python optimizer with the Studio's Rapier episode runner. No evaluation data."""
import json
import os
import random
import subprocess
import time
from pathlib import Path
from learning import RECOVERY, JOINT, H, CMU, start, finish
from recovery import RISE

out = Path(os.environ.get("OUT", "dist/r5/train"))
out.mkdir(exist_ok=True, parents=True)
runner = subprocess.Popen(["node", "tools/motor/rollouts.mjs"], env=dict(os.environ, OUT=str(out)),
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)


def run(**job):
    runner.stdin.write(json.dumps(job)+"\n")
    runner.stdin.flush()
    return json.loads(runner.stdout.readline())


def save(name, data):
    (out/(name+".json")).write_text(json.dumps(data, separators=(",", ":"), allow_nan=False)+"\n")


def train():
    rng = random.Random(452)
    # An exact zero readout observes a first attempt without changing it.
    p = dict(contract=RECOVERY, generation=0,
             weights=[round(rng.uniform(-.28, .28), 8) for _ in range(JOINT-H-1)]+[0]*(H+1))
    save("origin", p)
    started, cpu, history = time.perf_counter(), 0., []
    pool = run(indices=[1200+i*337 for i in range(84)], policies=[p])
    save("pool", pool)
    active = [s for s, r in zip(pool["scenarios"], pool["results"][0]) if r["active"]]
    print("Eligible:", len(active), flush=True)
    for g in range(18):
        cases = rng.sample(active, 5)
        rows = run(cases=cases, policies=[p], trace=True)["results"][0]
        payload = dict(policy=p, scenarios=cases, episodes=rows, seed=1452+g, reviews=[],
                       references=CMU, rise=RISE, objective="contact", parent=p["generation"])
        t = time.perf_counter()
        plan = start(payload)
        cpu += time.perf_counter()-t
        results = [[{k: v for k, v in row.items() if k != "samples"} for row in rows]]
        results.extend(run(cases=cases, policies=plan["options"][1:])["results"])
        t = time.perf_counter()
        result = finish(payload, plan, results)
        cpu += time.perf_counter()-t
        p = result["policy"]
        result.pop("probes")
        history.append(result)
        save("policy", p)
        save("rounds", history)
        save("cost", dict(seconds=time.perf_counter()-started, pythonSeconds=cpu, episodes=84+len(history)*15))
        print(g+1, result["best"], result["tiers"], "v", p["generation"], flush=True)


try:
    train()
finally:
    runner.stdin.close()
    runner.wait()
