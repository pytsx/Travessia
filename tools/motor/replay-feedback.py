"""Counterfactual test on an automated Studio receipt. Never writes to Studio."""
import argparse
import json
import os
import subprocess
from pathlib import Path
from learning import start, finish, predict

cli = argparse.ArgumentParser()
cli.add_argument("root", type=Path)
root = cli.parse_args().root
ui = root / "ui"
model = json.loads((ui / "after.json").read_text())
last = sorted((ui / "history").glob("round-*.json"))[-1]
receipt = json.loads(last.read_text(encoding="utf-8"))
assert receipt["result"]["policy"] == model and receipt["result"]["change"]
data = receipt["request"]
assert len(data["reviews"]) == 1 and data["reviews"][0]["vote"] == "A"
review = data["reviews"][0]
options = []
samples = review["examples"]
assert samples
requests = [data, dict(data, reviews=[dict(review, vote="B")]), dict(data, reviews=[])]
plans = [start(req) for req in requests]
assert plans[0] == receipt["plan"]
for plan in plans:
    options.extend(plan["options"][1:])
# Compare the very same attempt, geometry, seed and incumbent. Rerun in the
# headless engine using the posted authored NPC with no cached Rapier frame.
job = dict(cases=data["scenarios"], policies=options, trace=False)
result = subprocess.run(["node", "tools/motor/rollouts.mjs"], input=json.dumps(job)+"\n",
                        env=dict(os.environ, OUT=str(root / "counterfactual")), capture_output=True,
                        text=True, check=True)
rows = json.loads(result.stdout)["results"]
base = receipt["result"]["results"][0]
reports = []
for i, (request, plan) in enumerate(zip(requests, plans)):
    trial = finish(request, plan, [base]+rows[2*i:2*i+2])
    w = trial["policy"]["weights"]
    reference = plans[0]["options"][1]["weights"]
    reports.append(dict(label=["A", "B", "no vote"][i], labels=trial["preference"]["labels"],
                        proposalDiff=sum(a != b for a, b in zip(reference, plan["options"][1]["weights"])),
                        selectedDiff=sum(a != b for a, b in zip(model["weights"], w)),
                        outputDiff=max(abs(predict(w, dict(**e, min=-1, max=1, base=0))["action"]-
                                           predict(model["weights"], dict(**e, min=-1, max=1, base=0))["action"])
                                       for e in samples),
                        best=trial["best"], scores=trial["scores"], tiers=trial["tiers"]))
assert reports[1]["proposalDiff"] and reports[2]["proposalDiff"]
assert reports[0]["selectedDiff"] == 0, "Headless replay differs from Studio"
output = dict(automated=True, seed=data["seed"], scenario=data["scenarios"][0]["seed"],
              interval=[review["from"], review["to"]], trials=reports)
(root / "feedback.json").write_text(json.dumps(output, indent=2)+"\n")
for r in reports:
    print(r["label"], r["proposalDiff"], r["selectedDiff"], r["outputDiff"])
