# Camera effects composition (#136)
The host maintains its own accepted event authority, base body heading and
simulation clock. The engine accepts an explicit consequence magnitude and
reference unit, converts actual travel or source position to a bounded impulse,
then optionally computes a temporary aiming condition from an accepted sample.
It never moves a body, emits a projectile, awards damage, or advances the
simulation in the render clock.

* `acceptedImpactImpulse`: accepted magnitude and explicit profile, no spell,
  damage type, effect, or game data known to the engine.
* `acceptedImpactEvent`: immutable direction, normalized strength, explicit pose
  snapshot and actual point when known, otherwise labelled pose fallback. No
  fabricated hitpoint and no live actor reference.
* `impactAim`: optional effective heading/roll from an accepted spring sample.
  Caller applies the same heading to targeting and rendering; base heading is
  not overwritten. Directionless consequences do not invent a direction.
* `createComposedCameraImpact`: cosmetic spring advanced by render dt; accepted
  spring advanced only by the host's simulation dt. Sum in metres and smoothly
  bound, retain aim lock in reduced motion. Follow camera still owns obstacle
  sweep and final pose.
* `createContactCameraImpact`: stable native controller contact IDs; one pulse
  per contiguous observed contact, bounded by the host camera profile, no
  second contact query or physics integration. Clear/reset at scene/focus loss.

Divina uses the same accepted/cosmetic numbers and existing hit, cast, charge
and recoil profiles. Studio uses its actual controller collider callback and
translation-only profile (10 cm maximum; no rotation, no aim drift); the approved
A/B presentation is enabled by default with `?contactCamera=0` diagnostic
opt-out, and OS reduced-motion preference disables it. Real input path matched
exactly across both versions. Body/collider resolution, saved world and
projectile authority remain unchanged.

Distinct terrain gait profiles and sword-release pulse are later visual
increments of the roadmap. No new terrain/gesture authoring or virtual
collision classification is assumed here.

Native proof: `CHROME_BIN=<chromium> node tools/studio-camera-contact-browser.mjs`
uses a standalone exact Studio source bundle with observation-only camera pose
snapshot and trusted double-tap input. Same authored static block, seed, input
and fixed-step camera sample clock for default/opt-out/reduced. The approved
actor collision A/B had identical body paths; the subsequent block comparison
measured 7.56 cm camera pulse, under 0.045 mm body variance across browser
processes, 0 quaternion difference, and under 0.046 mm camera discrepancy
with OS reduced motion. Same-process native unit test requires exact body
state equality.
