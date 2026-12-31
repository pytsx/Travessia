"""R5. Offline kinematic supervision for the residual, never pose playback."""
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE if (HERE / "seed.json").exists() else HERE.parent.parent / "docs/articulated/neural"
RISE = json.loads((ASSETS / "rise-train.json").read_text())
if [c["id"] for c in RISE["clips"]] != ["140_01", "140_03", "140_08"]:
    raise ValueError("Referências de treino CMU incompatíveis")


def profile(data):
    if data != RISE:
        raise ValueError("Referências de recuperação incompatíveis")
    # Align by peak leg flexion, then by extension, not by elapsed game time.
    prior = {}
    for c in data["clips"]:
        seq = c["frames"]
        apex = max(range(len(seq)), key=lambda i: seq[i][1])
        end = min(range(apex, len(seq)), key=lambda i: seq[i][1])
        if end <= apex:
            raise ValueError("Fase de extensão ausente")
        def sample(k):
            return seq[round(apex+(end-apex)*k/10)][:3]
        velocities = [[(b-a)*data["hz"] for a, b in zip(u, v)]
                      for u, v in zip(seq, seq[1:])]
        limit = [sorted(abs(x[j]) for x in velocities)[int(.90*len(velocities))] for j in range(3)]
        prior[c["orientation"]] = dict(id=c["id"], limit=limit, extension=[sample(k) for k in range(11)])
    return prior


def target(x, role, profiles, clip):
    # Geometry is unsigned. Restrict pose supervision to the sagittal knee
    # hinge. The hip and elbow receive only a speed envelope. Never prescribe
    # a torso rotation from an inclination, nor infer a contact from a clip.
    value = x[35]*12
    reference = profiles["rise"]["supine" if x[22] < 0 else "prone"]
    mix = min(1, abs(x[0]))  # gravity projected onto the pelvis lateral axis
    side = profiles["rise"]["side"]
    goal = 0
    limit = profiles["land"][role]
    if role in ("hip", "knee", "elbow") and x[32] == 0:
        j = ("hip", "knee", "elbow").index(role)
        limit = (1-mix)*reference["limit"][j]+mix*side["limit"][j]
        if role == "knee" and (x[25] or x[27]):
            phase = round(max(0, min(1, x[23]))*10)
            angle = (1-mix)*reference["extension"][phase][j]+mix*side["extension"][phase][j]
            # Express bend above the physical lower stop; sampled hinge
            # rest cancels because min and max include that same offset.
            bend = .01 + x[33]*(x[42]-x[41])*math.pi
            goal = .48*clip((angle-bend)/.45)
    excess = math.copysign(max(0, abs(value)-limit), value)
    return clip(goal-.42*clip(excess/6)*(.55+.45*clip(x[38])))


def preserves(parent, candidate):
    # A win on an unrelated episode cannot cancel a lost physical result.
    def gates(r):
        return (r["impacts"] == r["requested"], r["strict"], r["pass"],
                r["returnTick"] is not None, r["post"] >= 120)
    return all(all(not a or b for a, b in zip(gates(p), gates(q))) for p, q in zip(parent, candidate))
