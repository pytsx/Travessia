"""CPU reference optimizer for the Travessia contact policy. No game code."""
import base64
import gzip
import json
import math
import random
import recovery
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ASSETS = HERE if (HERE / "seed.json").exists() else ROOT / "docs/articulated/neural"
SEED = json.loads((ASSETS / "seed.json").read_text())
CONTRACT = SEED["contract"]
N = len(CONTRACT["input"].split())
H = CONTRACT["hidden"]
JOINT = H * (N + 2) + 1
RECOVERY = dict({k: v for k, v in CONTRACT.items() if not k.startswith("cadence")},
                schema="travessia.motor/5", schedule="recovery-retry", count=JOINT)
RESCUE = dict(RECOVERY, schema="travessia.motor/6", schedule="support-loss")
MOCAP = (HERE / "mocap.gz" if ASSETS == HERE else ROOT / "engine/assets/mocap.gz").read_bytes()
CMU = base64.b64encode(MOCAP).decode()
ROLES = ["hip", "knee", "sole", "trunk", "shoulder", "elbow", "palm"]


def require(condition, message="Dados incompatíveis"):
    if not condition:
        raise ValueError(message)


def number(x, limit=1e6):
    return type(x) in (float, int) and abs(x) <= limit and math.isfinite(x)


def vector(v, n, limit=1e6):
    require(isinstance(v, list) and len(v) == n and all(number(x, limit) for x in v))
    return v


def check_policy(p):
    require(set(p) == set(SEED) and p["contract"] in (CONTRACT, RECOVERY, RESCUE), "Selecione uma política R4 a R6")
    require(type(p["generation"]) is int and 0 <= p["generation"] <= 1000000)
    vector(p["weights"], p["contract"]["count"], 4)


def clip(x, r=1):
    return max(-r, min(r, x))


def soft(x):
    return x / (1 + abs(x))


def forward(w, x):
    # Binary64, same order of additions as the portable JavaScript evaluator.
    h = CONTRACT["cadenceHidden"] if len(x) == 5 else H
    offset = h * (len(x)+1)
    out = w[offset+h]
    hidden = []
    for j in range(h):
        k = j * (len(x) + 1)
        y = w[k]
        for i, value in enumerate(x):
            y += w[k+1+i] * value
        hidden.append(soft(y))
        out += w[offset+j] * hidden[-1]
    return soft(out), hidden


def predict(w, row):
    if len(row["x"]) == 5:
        require(len(w) == CONTRACT["count"], "O especialista não altera a marcha")
        x = [clip(t, 2) for t in vector(row["x"], 5)]
        a, _ = forward(w[JOINT:], x)
        smooth = x[4] + clip(a-x[4], CONTRACT["cadenceSlew"])
        return dict(action=a, smooth=smooth, target=1+smooth*CONTRACT["cadenceMax"])
    x = [clip(t, 2) for t in vector(row["x"], N)]
    a, _ = forward(w, x)
    prev = row["x"][40]
    smooth = prev + clip(a - prev, CONTRACT["slew"])
    target = max(row["min"], min(row["max"], row["base"] + smooth * CONTRACT["max"]))
    return dict(action=a, smooth=smooth, target=target)


def references(data):
    # Accept only the exact licensed, retargeted archive bundled with this release.
    require(data == CMU, "A referência CMU difere da versão do Studio")
    clips = json.loads(gzip.decompress(base64.b64decode(data)))
    bones = ["thigh", "calf", "foot", "spine_02", "upperarm", "lowerarm", "hand"]
    profiles = {}
    for key in ("walk", "run", "land"):
        speeds = {k: [] for k in ROLES}
        for name, times, rotations in clips[key][1]:
            bone = name.split(".")[0].removesuffix("_r").removesuffix("_l")
            if bone not in bones:
                continue
            values = speeds[ROLES[bones.index(bone)]]
            for i in range(1, len(times)):
                a, b = rotations[4*i-4:4*i], rotations[4*i:4*i+4]
                dot = sum(x*y for x, y in zip(a, b)) / (math.hypot(*a) * math.hypot(*b))
                values.append(2 * math.acos(min(1, abs(dot))) / (times[i] - times[i-1]))
        profiles[key] = {k: sorted(v)[int(.90*(len(v)-1))] for k, v in speeds.items()}
    profiles["period"] = {k: clips[k][0]/2 for k in ("walk", "run")}
    return profiles


def preferences(records):
    require(len(records) <= 512)
    ids, diffs, labels = [], [], []
    for r in records:
        require(r["authorized"] is True and r["split"] == "train" and r["vote"] in ["A", "B", "approve", "reject"])
        require(r["id"] not in ids and isinstance(r["id"], str))
        require(0 <= r["from"] <= r["to"] < 36000)
        require(100000 <= r["seed"] < 200000 or r["seed"] >= 400000, "Avaliação reservada")
        ids.append(r["id"])
        a, b = (vector(r["features"][k], 6, 1) for k in "AB")
        sign = 1 if r["vote"] in ("approve", "B") else -1
        diffs.append([sign * (v - (u if r["vote"] in ("A", "B") else 0)) for u, v in zip(a, b)])
        require(len(r["examples"]) <= 24)
        for e in r["examples"]:
            require(r["from"] <= e["t"] <= r["to"] and number(e["action"], 1))
            # Query both actions at B's state. Reject withdraws the residual.
            require(number(e["reference"], 1))
            target = e["action"] if sign > 0 else e["reference"] if r["vote"] == "A" else 0.
            labels.append(([clip(v, 2) for v in vector(e["x"], 5 if len(e["x"]) == 5 else N)], target))
    w = [0.] * 6
    for _ in range(24):
        for d in diffs:
            g = .16 / (1 + math.exp(clip(sum(a*b for a, b in zip(w, d)), 60)))
            w = [.996*v + g*u for v, u in zip(w, d)]
    return dict(w=w, ids=ids, labels=len(labels)), labels


def optimize(w, rows, labels, profiles, seed, gait=False):
    """A weak kinematic prior on angular speed, then paired physical exploration."""
    h = CONTRACT["cadenceHidden"] if gait else H
    n = 5 if gait else N
    offset = h*(n+1)
    samples = []
    labels = [(x, y) for x, y in labels if len(x) == n]
    for row in rows:
        for m in row["samples"]:
            if len(m["x"]) != n:
                continue
            x = [clip(v, 2) for v in vector(m["x"], n)]
            if gait:
                # Compare the observed pace to the two retargeted half-cycles.
                v = 4*x[0]
                if v > .55:
                    walk, run = profiles["period"]["walk"], profiles["period"]["run"]
                    blend = max(0, clip((v-1.45/(2*walk))/(2.53/(2*run)-1.45/(2*walk))))
                    desired = walk + blend*(run-walk)
                    nominal = max(.38, min(.63, .54/math.sqrt(v)))
                    samples.append((x, .65*clip((desired/nominal-1)/CONTRACT["cadenceMax"])))
                continue
            if "rise" in profiles:
                require(x[53] == 1 and m["role"] in ROLES, "Fase de recuperação inválida")
                samples.append((x, recovery.target(x, m["role"], profiles, clip)))
                continue
            motion = "land" if x[52] else "run" if math.hypot(x[29], x[30]) > .62 else "walk"
            limit = profiles[motion][m["role"]]
            # Exceeding a joint's human envelope costs more as it takes load.
            v = x[35] * 12
            excess = math.copysign(max(0, abs(v) - limit), v)
            target = -.44 * clip(excess / 10) * (.55 + .45 * clip(x[38], 1))
            samples.append((x, target))
    rng = random.Random(seed)
    samples = rng.sample(samples, min(len(samples), 256))
    # Stratify minibatches so long takes cannot dilute a short authorized vote.
    if labels:
        samples += rng.choices(labels, k=max(24, len(samples)//2))
    out = w.copy()
    def loss():
        return sum((forward(out, x)[0]-y)**2 for x, y in samples) / max(1, len(samples))
    before = loss()
    for _ in range(3):
        rng.shuffle(samples)
        for start in range(0, len(samples), 24):
            batch = samples[start:start+24]
            grad = [0.] * len(w)
            for x, target in batch:
                y, hidden = forward(out, x)
                d = (y-target) * (1-abs(y))**2
                grad[-1] += d
                for j, z in enumerate(hidden):
                    k = j*(n+1)
                    grad[offset+j] += d*z
                    q = d * out[offset+j] * (1-abs(z))**2
                    grad[k] += q
                    for i, v in enumerate(x):
                        grad[k+i+1] += q*v
            out = [clip(v-.038*g/len(batch), 4) for v, g in zip(out, grad)]
    return out, dict(samples=len(samples), before=before, after=loss())


def check_rows(scenarios, rows):
    require(len(scenarios) == len(rows))
    for s, r in zip(scenarios, rows):
        require(s["split"] == r["split"] == "train" and s["seed"] == r["seed"] and s["kind"] == r["kind"])
        require(type(s["seed"]) is int and (100000 <= s["seed"] < 200000 or
                (s["seed"] >= 400000 and "document" in s)), "Partição reservada")
        for k in ("mm", "fullMm", "head", "slip", "spin", "assistance", "post", "effort", "requested", "impacts"):
            require(number(r[k]) and r[k] >= 0)
        require(r["fullMm"] >= r["mm"] and r["finite"] is True and r["fallback"] is False)
        vector(r["features"], 6, 1)
        if r["pass"]:
            require(r["mm"] <= 4 and r["post"] >= 120 and r["requested"] == r["impacts"])
        require(r["strict"] == (r["pass"] and r["fullMm"] <= 4))


def parity(p, rows):
    probes = [m for r in rows for m in r["samples"]]
    probes = probes[::max(1, len(probes)//24)][:24]
    probes = [{k: r[k] for k in ("x", "base", "min", "max")} for r in probes]
    for value in (0, 3, -3):
        x = [value] * N
        x[40] = clip(value)
        probes.append(dict(x=x, base=clip(value), min=-1, max=1))
    for value in (() if p["contract"] in (RECOVERY, RESCUE) else (0, 1, -1)):
        probes.append(dict(x=[value]*5, base=1, min=.92, max=1.08))
    return [dict(**r, **predict(p["weights"], r)) for r in probes]


def start(payload, *, max_cases=8):
    p, cases, seed = (payload[k] for k in ("policy", "scenarios", "seed"))
    check_policy(p)
    require(p["generation"] < 1000000 and 1 <= len(cases) <= max_cases)
    require(type(seed) is int and 1 <= seed <= 99999 and payload["objective"] in ("control", "contact", "smooth"))
    rows = payload["episodes"]
    check_rows(cases, rows)
    for row in rows:
        require(len(row["samples"]) <= 224)
        for m in row["samples"]:
            require(all(number(m[k]) for k in ["min", "max", "base", "action", "smooth", "target"]))
            require(m["min"] <= m["base"] <= m["max"] and m["role"] in ROLES + ["stride"])
            require(all(abs(m[k]-v) <= 1e-12 for k, v in predict(p["weights"], m).items()), "Inferência divergente")
    profiles = references(payload["references"])
    specialist = p["contract"] in (RECOVERY, RESCUE)
    if specialist:
        profiles["rise"] = recovery.profile(payload["rise"])
    preference, labels = preferences(payload["reviews"])
    center, fit = optimize(p["weights"][:JOINT], rows, labels, profiles, seed)
    if specialist:
        fit["rise"] = [c["id"] for c in payload["rise"]["clips"]]
    else:
        cadence, fit["cadence"] = optimize(p["weights"][JOINT:], rows, labels, profiles, seed, True)
        center += cadence
    rng = random.Random(seed)
    noise = [rng.uniform(-1, 1) * (.026 if i < JOINT-H-1 else .11 if i < JOINT else .019) for i in range(len(center))]
    if p["contract"] == RESCUE:
        # Explore a stronger readout when the loaded stance has already failed.
        for i in range(JOINT-H-1, JOINT):
            noise[i] *= 3.5
    options = [p]
    for sign in (-1, 1):
        weights = [round(clip(v+sign*d, 4), 10) for v, d in zip(center, noise)]
        options.append(dict(contract=p["contract"], generation=p["generation"]+1, weights=weights))
    return dict(options=options, preference=preference, fit=fit, profiles=profiles,
                probes=[parity(q, rows) for q in options])


def finish(payload, plan, results):
    require(len(results) == 3)
    cases = payload["scenarios"]
    require(results[0] == [{k: v for k, v in r.items() if k != "samples"} for r in payload["episodes"]])
    w = plan["preference"]["w"]
    contact = 2 if payload["objective"] == "contact" else 1
    style = 2 if payload["objective"] == "smooth" else 1
    def score(r):
        pref = clip(sum(a*b for a, b in zip(w, r["features"])))
        return (12*r["strict"] + 6*r["pass"] + min(1, r["post"]/120)
                - contact*(.24*r["fullMm"] + .12*r["mm"])
                - style*(r["slip"] + .06*r["spin"] + .005*r["head"] + .001*r["effort"])
                - .0003*r["assistance"] + .25*pref)
    tiers, scores = [], []
    for batch in results:
        check_rows(cases, batch)
        tiers.append([sum(r["impacts"] == r["requested"] for r in batch), sum(r["strict"] for r in batch),
                      sum(r["pass"] for r in batch), sum(r["post"] >= 120 for r in batch)])
        scores.append(sum(map(score, batch))/len(batch))
    # Veto loss of accepted impacts, whole-trajectory success, rise success or support.
    eligible = [i for i in range(3) if all(a >= b for a, b in zip(tiers[i], tiers[0]))]
    if plan["options"][0]["contract"] in (RECOVERY, RESCUE):
        eligible = [i for i in eligible if recovery.preserves(results[0], results[i])]
    best = max(eligible, key=lambda i: (tiers[i], scores[i]))
    policy = plan["options"][best]
    change = sum(x != y for x, y in zip(policy["weights"], plan["options"][0]["weights"]))
    return dict(policy=policy, change=change, scores=scores, tiers=tiers, best=best, seed=payload["seed"],
                objective=payload["objective"], preference=plan["preference"], fit=plan["fit"],
                results=results, scenarios=cases, parent=payload["parent"], probes=plan["probes"][best])
