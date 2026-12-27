# Literal sword reach feasibility — research only (#98)

Base: actual main `8ac752f07839d6ec74d7ed8937d1e2152b51e06c`.
The script mounts the actual Divina rig and original sword with the existing
character code, samples the original active marker poses, and explores two
**diagnostic pose variants**, not authored/approved animations. It uses the
existing `limbSolver` and a test-only copy of the strict sweep from checkpoint
`9290816a08d91b3b3cb8972edb0f8993fc853d62`. No game/engine default, authority,
damage, player displacement, blade asset, runtime or save is changed.

Run:
```sh
node --import ./tools/test-physics.mjs tools/blade-feasibility/research.mjs
```

The report is emitted before the original strict assertion. It **fails**
the strict world-length invariant (max measured difference 9.94 µm vs 1e-8 m
gate); this is not approved animation or a PASS. Local bone scales and
positions (except explicitly shifted test pelvis) are exactly unchanged.
Node/Rapier and Three matrices differ microscopically in world measurements.
Actual test root displacement is exactly zero, max target ankle error 2.58 µm.

| Diagnostic active poses | Max radial reach | Forward reach | Blade height range | Native contacts |
|---|---:|---:|---:|---|
| Original | 1.493 m | 1.394 m | 1.515–2.221 m | Standing |
| Rooted diagonal shoulder-led cut | 1.848 m | 1.691 m | .804–1.209 m | Standing, low |
| Planted split stance + pelvis lean | 2.033 m | 1.999 m | .496–.990 m | Standing, low |

Original blade length .924 m; upper arm .251 m, forearm .244 m.
The tested variants both keep the actual blade and segment scale. Neither
reaches the far center at 2.5 m nor the authored edge center at 3.27 m
(authored reach 2.85 m + target radius .43 m). A native wall query blocks
the standing target in all three rooted probes.

For the existing authored edge, a constant hypothetical forward root
advance of at least .821 m is needed even with the planted-lunge pose.
An intentionally non-authoritative direct position offset is not evidence
of legal movement: it can start beyond the wall. A separate **replica**
using the actual native KCC therefore requests .846 m over 9 fixed ticks
(5.64 m/s average): open floor resolves .846 m and the edge contact succeeds,
while a full-height wall 1 m ahead resolves only .485 m and the edge contact
fails. This is a tradeoff measurement, not approval to move the real player;
the pose-only samples also do not establish continuous wind-up, foot
transition or camera choreography.

Decision: either explicitly accept a shorter literal contact range, or
approve coordinated motion/real KCC lunge plus revised visual choreography
and perform full gameplay/visual validation. The existing authored strike
stays unchanged pending that decision. Do not replace the current combat
volume with this research tool or claim complete strict blade collision.
