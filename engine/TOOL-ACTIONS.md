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

## Opt-in contact-directed track (engine primitive; no game activation)

`planToolContact(data,{origin,target,yaw,duration,fixedStep,side,
contactFraction,normal,maxError,maxCorrection})` may adjust an existing
authored version-1 action. It searches an actual sampled contact segment
at **fixed simulation tick phases**, not arbitrary interpolated video frames.
At most 128 candidate ticks and 6 attempts are allowed. The existing
`limbSolver` retargets the upperarm/lowerarm/hand chain in a disposable pose
hierarchy, preserving its authored bone lengths/positions and original
pelvis, torso, legs and root trajectory. It retains the authored wrist
orientation, bounds elbow flexion and rejects >.65rad joint-local correction,
out-of-reach or wrong approach direction. The resulting action uses the
same `defineToolAction` sampler for visible rig and world contact endpoints.
If the authored track already reaches within tolerance, no retarget is used.
A plan predicts reach only: it is never permission to damage, dig or collect.

`beginToolSweep` still resolves actual native motion, active marker,
deduplication and earliest obstruction. Its event's historical `point`
is explicitly the moving sphere center. If the native query returns a
true moving TOI witness, event.`contactPoint` and normalized
`direction` carry surface position and measured approach (and
`contactNormal` where the native port supplies it). Rapier cylinder
shape2 witnesses are transformed from local to world coordinates.
Start-overlap/zero movement never emits a physical impact witness. A
new surface witness must also lie within native sphere-radius tolerance
of its reported center; a distant fabricated point is rejected.
A physical receiver may consume only the actual accepted contact with
these fields, e.g. via `contactStimulus`; the predicted target never
becomes an impact position. The host still controls tool hardness, energy,
eligible target/material, work/custody, damage and save transaction.

CPU proof `tests/tool-contact-plan.test.mjs`: one exact authored sword
rig/track with real mounted sword and conservative head contact segments
inside the visible axe, hoe and pick geometries of Veredas #423.
A five-centimeter aim offset is solved on the fixed clock and all four
actually collide with Rapier cylinders, with no change to non-arm joints.
Axe witness yields 0.07m³ authored bark response. Hoe and pick hit real
native streamed terrain triangles in a controlled raised-ledge fixture,
yielding 0.421875m³ dry-loam and fractured-scree response (1771.875J and
15187.5J work), respectively; 10J denied. These are material response
receipts, not gameplay commits. Native blocker defeats predicted hit,
unreachable target is denied, static overlap has no new surface witness.

No default game activation. Veredas's current standing cosmetic arm swing
does not reach actual ground with its short tools. It needs an authored
supported crouch/kneel-work track from the existing action catalog and
native KCC stance, and an action lifetime in the game loop. At a paid
click, select an intended cell and retained target, plan an eligible track,
sample the same mount used for render and sweep actual tool head/shaft
through resident native terrain/scenery; on an accepted witness authorize
the current selection/receipt afresh (revision, tool, material, ownership).
Never commit voxel removal solely on cursor/plan. For ground, the
`sweepTerrainContact` witness is eligible only for the selected receiver;
other terrain/scenery remains an obstruction. The existing character
occlusion port needs an explicit eligible terrain-vs-blocker distinction
before enabling that host path. For Divina, existing sword lunge/KCC
and host damage stay authoritative; the prior experimental aim arc
and its native gait/foot constraints are separate activation gates.

### Fixed-tick aimed work actions

`planToolContact` optionally accepts a narrower `contactWindow` inside its
authored pose window, so stance preparation and recovery cannot become
contact targets. `beginAimedToolAction` joins the same immutable planned
pose to the existing native swept-head query. It advances only on successive
integer simulation ticks; cancellation, stale live authority, prior
obstruction and start-overlap cannot mint a material witness. The returned
receipt carries the actual clipped sample segment and native witness, not a
ray aimed from the character to a hypothetical target. The host still
validates ownership, resources, support and atomic mutation.

Veredas authors a planted female humanoid ground-work
sequence with the native rig and existing limb solver. A single native
top-surface cell at a time may be selected; the host revalidates its live
surface lease, material, revision, tool and four support samples, and
rechecks the actual native segment immediately before the existing atomic
sculpt transaction. No new body/collider/terrain solver. The new default single-upper-face path
does not cover vertical faces, batch brushes, axe or the sword's existing
combat action; they retain previous behavior until separately validated.
