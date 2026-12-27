# Camera-local arm carry

The actor's sampled rig remains the pose owner. `firstPersonViewmodel`
copies that pose before the world action, then uses `createArmCarry()`
from the humans entry point to calculate passive presentation controls.
It does not hide a mesh, move the camera, mutate physical state, or create
another gait/action clock.

Each side is `free`, `held` (physical item), or `ready` (an empty hand
available for an equipped action). Action and equipment transitions take
priority. A ready hand follows the native stride more freely during walk,
lowering and returning with the existing distance-driven gait. A held item's
legacy carry and the native sprint remain intact. Pitch/yaw inertia derive
from physically resolved travel and view rates, not elapsed-time oscillation.

Optional `armInfluences` may be passed through the presentation input:
`{surface:{l:{pitch,yaw},r:{pitch,yaw}},body:{l:{pitch,yaw},r:{pitch,yaw}}}`.
These are visual-only actor-local radians and each source is bounded before
the sum. Missing or invalid signals contribute zero; action/equip masks remove
passive offsets through the existing damped response. Surface and body event
producers are intentionally not introduced in this pilot; the API is available
to receive validated samples from shared future contact/impact systems.

Only an entry from an actually modified ready-walk blends from the last presented chain for at most
65 ms, ending immediately at normalized action phase 0.20. The accepted
action/IK clock remains untouched, including late presentation snapshots.
