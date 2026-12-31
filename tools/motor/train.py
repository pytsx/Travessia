"""Reproducible headless path. Run at repository root with Python >=3.9."""
import argparse
import json
import os
import subprocess
import time
from pathlib import Path
from learning import start, finish, SEED, CMU, predict

parser = argparse.ArgumentParser()
parser.add_argument("--output", default="dist/physical")
parser.add_argument("--rounds", type=int, default=18)
parser.add_argument("--evaluate", type=Path)
args = parser.parse_args()
directory = Path(args.output)
directory.mkdir(exist_ok=True, parents=True)
clock = time.perf_counter
runner = subprocess.Popen(["node", "tools/motor/rollouts.mjs"], env=dict(os.environ, OUT=str(directory)),
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)


def run(**job):
    runner.stdin.write(json.dumps(job) + "\n")
    runner.stdin.flush()
    return json.loads(runner.stdout.readline())


def save(name, data):
    (directory / (name+".json")).write_text(json.dumps(data, separators=(",", ":"), allow_nan=False)+"\n")


def train():
    p, history, elapsed, start_time = SEED, [], 0., clock()
    for g in range(args.rounds):
        # The indices alternate sex, perturbation, contact material and support.
        indices = [42000 + ((g*4+j)*343 % 48000) for j in range(4)]
        batch = run(indices=indices, policies=[p], trace=True)
        episodes = batch["results"][0]
        payload = dict(policy=p, scenarios=batch["scenarios"], episodes=episodes, seed=413+g,
                       reviews=[], references=CMU, objective="contact", parent=p["generation"])
        t = clock()
        plan = start(payload)
        elapsed += clock()-t
        results = [[{k: v for k, v in r.items() if k != "samples"} for r in episodes]]
        results.extend(run(cases=batch["scenarios"], policies=plan["options"][1:])["results"])
        t = clock()
        result = finish(payload, plan, results)
        elapsed += clock()-t
        p = result["policy"]
        result.pop("probes")
        history.append(result)
        save("trained", p)
        save("rounds", history)
        save("cost", dict(seconds=clock()-start_time, pythonSeconds=elapsed, episodes=12*len(history)))
        print(g+1, indices, result["best"], [round(v, 2) for v in result["scores"]], "v", p["generation"], flush=True)
    save("profiles", plan["profiles"])
    return p


def evaluate(p):
    pairs = [None, p]
    for split, base in (("validation", 72000), ("blind", 72000)):
        indices = [base + 343*i for i in range(48)]
        batch = run(indices=indices, split=split, policies=pairs, trace=True)
        checked, error, by_role = 0, 0, {}
        covered = set()
        for rows in batch["results"]:
            for row in rows:
                for m in row.pop("samples"):
                    pred = predict(p["weights"], m)
                    error = max(error, *(abs(m[k]-v) for k, v in pred.items()))
                    checked += 1
                    covered.add(m["role"])
                    by_role[m["role"]] = by_role.get(m["role"], 0) + 1
        assert checked > 100 and error <= 1e-12
        batch["parity"] = dict(observations=checked, maxError=error, roles=sorted(covered), counts=by_role)
        save(split, batch)
        print(split, batch["parity"], [sum(r["strict"] for r in rows) for rows in batch["results"]], flush=True)


try:
    evaluate(json.loads(args.evaluate.read_text()) if args.evaluate else train())
finally:
    runner.stdin.close()
    runner.wait()
