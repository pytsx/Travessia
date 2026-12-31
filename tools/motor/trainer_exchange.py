"""Portable motor policy adapter, not a trainer or a running service.

The Studio exports JSON requests and accepts explicitly imported candidate
responses. PyTorch is optional and is never a dependency of the game.
"""
import json
import math
import sys
import subprocess

REQUEST = "travessia.training.request/1"
RESULT = "travessia.training.result/1"
INPUTS = 'downX downY downZ vx/3 vy/3 vz/3 pressureX/.4 pressureY/1.5 pressureZ/.4 capture/.2 tilt/pi spin/12 bodyMass/80 penetration/.004 own soleLoad handLoad kneeLoad elbowLoad friction groundX groundZ face stand stageTime/2 transfer gather extend stabilize requestedX/3 requestedZ/3 side axis/2 angle/range error/range speed/12 torque/200 length/.5 chainLoad contralateralLoad previous jointMin/pi jointMax/pi hip knee sole trunk shoulder elbow'

def validate_policy(policy):
    if sorted(policy) != ["contract", "generation", "weights"]:
        raise ValueError("Invalid policy shape")
    contract = policy["contract"]
    n = len(contract["input"].split())
    width = contract["hidden"]
    if contract["schema"] not in ("travessia.motor/1", "travessia.motor/2", "travessia.motor/3"):
        raise ValueError("Unsupported motor contract")
    if contract['input'] != INPUTS or n != 49 or width != 8 or contract["count"] != (n + 2) * width + 1:
        raise ValueError("Invalid dimensions")
    if (contract["anatomy"], contract["activation"], contract["clip"], contract["output"],
        contract["max"], contract["hz"]) != ("contact-transfer/biped", "softsign", 2, "residual-rad", 0.12, 60):
        raise ValueError("Incompatible motor semantics")
    if type(policy["generation"]) is not int or not 0 <= policy["generation"] <= 1_000_000:
        raise ValueError("Invalid generation")
    if len(policy["weights"]) != contract["count"] or any(type(w) not in (float, int) or not math.isfinite(w) or abs(w) > 4 for w in policy["weights"]):
        raise ValueError("Invalid weights")
    return policy

def softsign(x):
    return x / (1 + abs(x))

def inference(policy, observation):
    """Literal JS motorOutput equivalent; output is dimensionless, not torque."""
    p = validate_policy(policy)
    weights = p["weights"]
    n, width = len(p["contract"]["input"].split()), p["contract"]["hidden"]
    if len(observation) != n:
        raise ValueError("Observation length")
    x = [max(-2, min(2, v)) for v in observation]
    stride = n + 1
    y = weights[-1]
    for k in range(width):
        z = weights[k * stride] + sum(w * v for w, v in zip(weights[k * stride + 1:(k + 1) * stride], x))
        y += weights[width * stride + k] * softsign(z)
    return softsign(y)

def torch_model(policy):
    """Optional differentiable PyTorch mapping with JS-identical weight ordering."""
    import torch
    from torch import nn
    p = validate_policy(policy)
    n, width = len(p["contract"]["input"].split()), p["contract"]["hidden"]
    w = torch.tensor(p["weights"], dtype=torch.float64)
    net = nn.Sequential(nn.Linear(n, width, dtype=torch.float64), nn.Softsign(),
                        nn.Linear(width, 1, dtype=torch.float64), nn.Softsign())
    with torch.no_grad():
        hidden = w[:width * (n + 1)].reshape(width, n + 1)
        net[0].bias.copy_(hidden[:, 0]); net[0].weight.copy_(hidden[:, 1:])
        net[2].weight.copy_(w[width * (n + 1):-1].reshape(1, width))
        net[2].bias.copy_(w[-1:])
    # Caller must clip observations to [-2, 2], use actual simulator receipts,
    # and validate a new candidate in Studio. No training is performed here.
    return net

def export_torch_policy(model, original, generation):
    import torch
    p = validate_policy(original)
    hidden = torch.cat((model[0].bias.detach().reshape(-1, 1), model[0].weight.detach()), dim=1).reshape(-1)
    weights = torch.cat((hidden, model[2].weight.detach().reshape(-1), model[2].bias.detach().reshape(-1))).cpu().tolist()
    return validate_policy({"contract": p["contract"], "generation": generation, "weights": weights})

def wrap_candidate(request, policy):
    if request.get("schema") != REQUEST or request.get("domain") != "motor" or request.get("domainVersion") != 1 or request.get("backend") != "motor-research-v1":
        raise ValueError("Incompatible request")
    parent, candidate = validate_policy(request["policy"]), validate_policy(policy)
    if candidate["generation"] <= parent["generation"] or candidate["contract"] != parent["contract"]:
        raise ValueError("Candidate version/contract")
    if any(c["split"] != "train" for c in request["scenarios"]) or any(r["split"] != "train" or r["authorized"] is not True for r in request["feedback"]):
        raise ValueError("Reserved/unauthorized data")
    return {"schema": RESULT, "domain": request["domain"], "domainVersion": request["domainVersion"],
            "backend": request["backend"], "request": request["id"], "parent": request["parent"], "policy": candidate}

class RapierRollout:
    """Persistent Node evaluator; actual JS/Rapier episodes, not a Python replica."""
    def __init__(self, cwd=None):
        self.process = subprocess.Popen(['node', 'tools/motor/rollout.mjs', '--stream'], cwd=cwd,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    def evaluate(self, request, scenario_index, policy, reference='parent'):
        message = {'request': request, 'scenarioIndex': scenario_index, 'policy': policy, 'reference': reference}
        self.process.stdin.write(json.dumps(message, separators=(',', ':')) + '\n')
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError('Rapier evaluator exited')
        result = json.loads(line)
        if not result['ok']:
            raise ValueError(result['error'])
        return result['value']
    def close(self):
        self.process.stdin.close(); self.process.wait(timeout=30)
    def __enter__(self):
        return self
    def __exit__(self, typ, value, trace):
        self.close()

if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Use inference (stdin JSON {policy,observations}) or wrap (stdin JSON {request,policy})")
    data = json.load(sys.stdin)
    if sys.argv[1] == "inference":
        print(json.dumps([inference(data["policy"], row) for row in data["observations"]]))
    elif sys.argv[1] == "wrap":
        print(json.dumps(wrap_candidate(data["request"], data["policy"])))
    elif sys.argv[1] == 'rollout':
        with RapierRollout() as evaluator:
            print(json.dumps(evaluator.evaluate(data['request'],data['scenarioIndex'],data['policy'],data.get('reference','parent'))))
    else:
        raise SystemExit("Unknown command")
