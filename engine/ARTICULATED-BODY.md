# Articulated body v1 — pilot contract

Authority is leased, never blended between two writers.

* characterWorld.step owns gameplay x/y/z, support, travel, velocity and
  ground acceptance. Its world is a query host. sync can refit it by calling
  step, so dynamic bodies must **never** be integrated in this world.
* rigidWorld.step is a 60 Hz simulation host. During a physical lease the
  native segment bodies, colliders and joints own pose, including the root.
  The host advances once for all leases. The view reads the result in parent
  order. No solver in a render callback, no second world per character.
* RigRoot, the imported skeleton and weighted geometry own bind data.
  The clip mixer, gait, groundActionMotion, quadruped presentation and
  creature rig supply intent. Sample fresh animation, then gather real
  surfaces, fit the common root to all reach intervals, orient support
  patches and use locomotion.limbSolver with a constrained anatomical pole.
  Delegate remaining intra-pose conflicts to the existing articulated
  contacts provider. The checkpoint c979ff6 supplies segments, chains,
  ignore masks, measure/resolve/reset. Do not run a second limb collision
  pass or change its owner in quadruped-presentation.
* Body/exterior sockets are read after the final bone update. Combat uses
  independent fixed-tick tool sweeps, spell/projectile origin, combat
  contacts and viewmodel capture. They must keep their existing sampler
  until equivalence is demonstrated. No lease in a combat, first-person,
  cinematic, flight, scripted death or save window. The original
  posture-controller, terminal-side-pose, deck frame and camera support
  continue to own their respective routes. No save fields or damage events.

## Data and clock

JSON v1, SI units, radians, Y up. A parent-first tree of segment IDs maps
from/to bones to native volumes. Optional mass properties are expressed in
the segment frame. Otherwise Rapier derives inertia and mass distribution
from the collider. Revolute axes are in actor space at activation, limits
relative to the recorded reference bend. Supports name a three-bone chain,
pole in actor space, sole point in tip space and patch radius. A socket
names a bone and local point. Named groups and ignore pairs contain segment
IDs. Reject missing bones, cycles, invalid dimensions and resource excess
before creating native state. Scale and anatomy come from the bound rig.

At fixed ticks: sample intent once, query, fit, submit any impulse once,
advance the host, publish one pose and diagnostics. During a fall, animation
does not drive a second root. A control handoff requires a supported,
converged state. Distance can reduce diagnostic detail, never change gravity,
joint limits or collision rules. Reset anchors on teleport and pool release.
The host owns disposal before world teardown. The Studio reads the same
recipe and debug geometry. No game or species dispatch in the solver.
