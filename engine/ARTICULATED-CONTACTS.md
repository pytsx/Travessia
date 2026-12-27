# Articulated contacts — initial native presentation capability

World/actor collisions remain Rapier/KCC, and authoritative tool sweeps remain
the fixed-tick authored blade samplers. This API addresses a different
problem: a skinned articulated body whose limbs intersect **one another**.
It neither creates a second physics world nor modifies collider/health,
root position, movement, attack eligibility or gameplay events.

## Contract

`createArticulatedContacts({rig,mesh,profile})` compiles bounded anatomical
segment contacts once per existing rig. The profile supplies independent
two-joint chains, bend-plane limits, capsule axial segments and a mask of
allowed overlap/attachment pairs. The supplied humanoid profile uses the
same native Quaternius-compatible bones for ordinary and proportioned rigs.
The proximal and distal joint axes come from the bind matrices; radii are
the 80th percentile of strongly weighted real bind vertices within the
middle of each segment. Explicit radii are supported. Torso is a fixed
capsule over the existing spine. Adjacent joint and anatomical attachment
overlap is masked; all remaining pairs are examined deterministically.
The bounded capsule approximation is **not** exact triangle intersection,
nor a claim of complete soft-tissue/ragdoll simulation.

After the existing native animation/IK pose owner has produced actual
shoulder/hip and wrist/ankle positions, `resolve()` minimally rotates each
bend plane around its fixed distal axis. It preserves segment translations,
scales, the root, and the distal world orientation. Three bounded coordinate
passes select from candidate angles. The static solve reserves a 2 mm
separation margin only for an existing contact. Tiny imported quaternion
errors are projected back to the real original endpoint with at most
three differential iterations; no bone translation is used. The diagnostic
reports actual before/after depth, sum and contact count, rather than
claiming convergence when constraints conflict.

Moving poses may pass `maxChange` (radians per sample), which limits the
change in the correction rather than modifying the underlying native
stride. `reset()` clears history on a lease/mode reset. `measure()` reads
actual current bones without changing them. The caller must first sample
the source pose, not accumulate corrections on repeated source poses.

## First consumer and real evidence

The existing quadruped presentation adds the shared constraint after
hand/foot IK, re-samples actual skin clearance when a joint changes and
preserves the original actor/anchoring contracts. Existing rest transitions
blend corrected poses; running corrections are bounded with the real
elapsed time. `selfContact:false` is an explicit diagnostic A/B only.
No game-specific creature rule or pose-specific coordinate override.

- Actual native bind skin, male/female/elongated-arm variants at 1x, 1.24x,
  2.03x: static crouch maximum core capsule overlap approximately
  14.66/14.54/10.76 cm (model scale) → zero. Actual strongly weighted arm
  skin vertices inside leg core capsules (301/398/113 at 1x) → zero.
- Distal tips <0.1 µm error, normalized world orientation <1 µrad, exact
  bone lengths and actor parent transform; zero contact-free corrections.
- Same native 90-frame extended gait at 3 m/s: max overlap 14.45→5.93 cm,
  mean 8.18→1.19 cm; angular max/p95 unchanged about 1.093 rad, planted
  supports 121→121. Remaining dynamic contact residual is explicit:
  preventing a large instantaneous correction takes precedence.
- Existing demonstrated crouch entry/exit, supported skin, native
  collision, and death continuity are retained. Terminal collapse is
  intentionally **not** changed: forcing zero capsule penetration in
  interpolated terminal poses introduced angular jumps; additional
  articulated contact planning is required there. Active authoritative
  sword/action frames and first-person capture remain untouched, pending
  verification that both visual and authoritative pose samplers can use
  the same constraint. No promise of self-collision on all humanoid
  actions is made by this initial integration.

Run `node --import ./tools/test-physics.mjs --test tests/articulated-contacts.test.mjs`
for the actual native skin and motion assertions. Existing strict
crouch, gait and terminal tests remain unchanged.
