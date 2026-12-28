# Optional aquatic host re-entry edge

Extends the existing opt-in aquaticRecovery / fluidProfile path from #326.
No default activation, no new public host motor, no change to Max response,
game balance, movement, fluid forces, timers or native KCC. The original
native recovery, clearance, read-only adoption and ownership release are
still authoritative.

The host previously consumed its dry attempt latch on a deferred wet
request and could call the actual denied adoption probe again on every
controlled tick. The optional edge budget now runs only after a native
wet-history receipt. It spends one real recovery request per already
qualified 24-loaded-rest support generation; deferral does not consume
the request. It spends one actual adoption probe per generation only
inside the existing post-clearance callback. After a denial, a new
probe needs observed actual support loss, a new generation, 24 existing
loaded resting ticks, actual assisted recovery and existing controlled,
clearance and read-only KCC evidence. Wall removal, elapsed time,
permission changes, or brief contact cannot grant a new probe. Dry
legacy logic is unchanged (optional host may remember a prior dry
denial to avoid treating wet entry on the same support as a new edge).
The budget is reset only when a new articulated lease is acquired.

## Native evidence

Controlled changing-fluid chamber (real CC0 humanoid rig, native
15-segment/14-joint system, same host clock and existing motor):
dry controlled t404; near-neutral flood then drain gives generation1;
actual native KCC wall probe denied t407, no movement or body change.
An actual density1000 flood produces 24 consecutive zero-reaction,
zero-contact floating frames. Drain only changes the environment.
Transient gen2 does not qualify; gen3 reaches actual loaded rest24 at
t583 (ground reaction11.6247Ns), exactly one existing recovery request
t584. Actual controlled t793, margin+.04954m, tilt .03408rad, and single
actual accepted probe at t793; root continuity <1e-5m, joints14→0 at
t794, one placement, returns1. Ordinary KCC move count stays37
throughout physical ownership; next ordinary step moves exactly once.
No extra impulse, teleported rig, or forced state. This is a controlled
flood/drain chamber, not swimming or a real game shore traversal.

Before/after pristine #326 on the same local native runtime:
600/600 exact native rigid state, contacts, actor movement and authority
for original/default, original/opt-in dry, candidate/default and
candidate/opt-in dry. Current test retains exact default/opt-in parity.
Prior two actual dry acquisitions remain exact (428+452 ticks).

Reproduced 991 actual Aqueronte native wet ticks with the optional edge
policy: baseline digest d90f66f67be0f302b13bdc980e67296c6e023f8db8bf405946ec29a3bec6cda6
unchanged, full physical rows and admissions exact against existing
fluid-only and #326 gated controls. One genuine recovery request at
887, no adoption. Final buoyant ratio1.116, ground reaction0, floating.
No active stroke, swimmer, shore navigation or game recovery is claimed.
The actual lease remains physical until valid native support.
The host must retain the leased collision region and suppress ordinary
capsule movement/drift while physical ownership is active. Rebase and
sector lifetime must follow the existing lease contract.

Tests: node --import ./tools/test-physics.mjs --test --test-concurrency=1
tests/aquatic-host-edges.test.mjs tests/aquatic-recovery.test.mjs
tests/aquatic-handoff.test.mjs tests/aquatic-shore-chamber.test.mjs
tests/aquatic-shore-dry-parity.test.mjs tests/articulated-aquatic-wet.test.mjs
tests/articulated-fluid-rig.test.mjs tests/character-adoption.test.mjs
(24/24).
