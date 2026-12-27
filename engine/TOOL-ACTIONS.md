# Native tool action sampler and contact (#98)

A game owns its authored motion track, mount, effect and physics rules.
The engine samples the declared native joint hierarchy, using normalized
quaternions and identical interpolation for the posed rig and its world tool
endpoints. Contact is a bounded native Rapier sphere sweep along the blade
axis between fixed-tick samples, clipped to the existing action markers.
This is not triangle-mesh collision or a new physics world.

`defineToolAction` accepts version 1 joints, bounded frames (position and
quaternion by joint, root vertical offset), and a rigid mounted tool with
base/tip points. `apply` uses a continuous entry/recovery blend to existing
native motion; the active interval is the actual calibrated pose, not a
fabricated combat envelope. Tool coordinates derive from the exact same
hierarchy and mount as that active pose. A camera-local rig can consume the
same gesture, without becoming the authority for contact.

`beginActionAdvance` supplies a bounded displacement request over an action's
simulation clock. The caller passes it into the existing KCC movement once;
no root teleport, catch-up of obstructed distance or secondary motion. The
live origin rebase translates the previous swept endpoints, and a different
visit/controller cancels the action rather than sweeping across worlds. The
native tool query can inspect the actual scenery/world colliders and logical
actor hurtboxes using Rapier's shape operations.

## Divina pilot

The original .39s sword action, damage 34/55, cooldown .4/.56, marker window
[.14625,.24375], crate and author-owned ritual paths remain. The host asks
for .846m advance by the opening marker; an occupied body can limit advance,
then native KCC resolves wall and terrain. The accepted damage executor is
still called exactly once for a physical target. The old authored reach
2.85m/cone is no longer an independent damage volume.

The existing male Quaternius rig and the original .924m mounted blade are
not replaced. `tools/sword-lunge-author.mjs` derives an explicit
two shoulder-led split-stance tracks using the existing limb solver and exact
mount: the original broad low cut and a high-right descending diagonal
finish at the left, using the same marker window. The already persisted
accepted-strike counter selects diagonal/low alternately, independent of
HP, target, combo damage or cooldown. There is no finisher or random path. Float32 sampled quaternion magnitudes caused microscopic apparent
scale drift; normalize only the authored action's rotations, preserving
bone vectors/scales and the strict 1e-8m invariant. Runtime native mounted
world/overlay parity measured <8e-15m. No external assets.

Actual fixed-step native Game tests at initial facing center: 1.2m standing
and low (advance .397m bounded by actual body), 2m, 2.5m, and authored edge
center 3.27m (target radius .43, advance .845926m) hit once; 3.55m misses.
Wall at 1m resolves .255m and no target damage. Original contact regression
including two targets, free orbit, gear/dash/hurt cancellation and frozen
ritual remains. The former 200ms free-mode sector contact is now the measured 173–174ms
diagonal and 179–180ms low physical contact in both views, inside the same marker.
At 720×460 native viewmodel projection, the diagonal's blade axis has
at least 96% visible on 5/6 fixed active samples, compared with 3/6 for
the lower variation. The diagonal tip moves from right/high to left/low
(1.52m vertical drop), without changing the camera or the sword/rig dimensions. Physical arc is narrower at its outer lateral edge; the
former generous sector covered points the actual blade cannot reach. This
is a real balancing tradeoff, not a fully equivalent envelope.

Actual native Chromium/WebGL proof (same fixed seed, same arena) repeated each
variant in first and third person at near and edge distances, plus both
variants behind a wall: ten accepted actions alternate exactly, both views
match event times and resolved displacement, all unobstructed hits apply 34
HP once, and wall hits apply zero. Near contact times are .159214s diagonal
and .171519s low; edge times are .189388s and .194848s respectively. Strict
mounted blade dimension holds throughout active frames; no page/network/GL
errors or context loss. A native video shows both variants side by side.
The pilot does not claim arbitrary pose collision or a fully equivalent
lateral sector; full campaign and build regressions remain release gates.
