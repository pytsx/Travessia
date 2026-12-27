# Contextual world interactions — first increment (#132)

The engine supplies deterministic selection and the lifecycle of interaction
intents, not quest or inventory rules. Games supply their read-only
`actor(sourceId)`, `candidates(sourceId)`, `visible(sourceId, source, target)`
and `authorize(sourceId, target, definition)` queries, and an authoritative
synchronous `commit(event)` handler. No callbacks or source code are loaded
from authored JSON. The host supplies stable scene-local IDs (string or
nonnegative integer); IDs cannot be recycled within an interaction runtime.

```js
import { defineInteractionActions, worldInteractions } from '@travessia/engine/world-interaction'

const actions = defineInteractionActions([{
  id: 'push', range: 2.25, height: 1.15, halfAngle: Math.PI / 3,
  durationTicks: 18, commitTick: 9, priority: 0, exclusive: true
}])
const interaction = worldInteractions({ actions, actor, candidates, authorize, visible, commit })
// Once the world's authoritative fixed tick has resolved movement:
const focus = interaction.resolve('player') // prompt only, no effects or claim
if (newInputEdge) interaction.request('player', ++sequence, focus)
interaction.step(interaction.tick + 1)
const events = interaction.drainEvents() // presentation only
```

- Source pose supplies world `x/y/z/yaw`. Target entries supply
  `id, actionId, position:{x,y,z}` and optional integer priority (bounded to
  ±1e6, same as action priority). Candidate pairs must be unique. Engine
  filters by horizontal range, vertical difference, cone, authority, LOS
  and claims; sorts by combined priority, distance + yaw cost, then stable
  target/action IDs. Position is a world-space action anchor, not a
  camera-controlled cosmetic socket. Host collision/LOS remains authoritative.
- The input caller passes the previously presented focus snapshot. A stale
  target cannot silently redirect to a different object. Requests consume a
  positive monotonically increasing sequence per actor, even when denied.
  Repeated key events must not generate new edges. Actor/target storage is
  bounded; dispose/reset the runtime with its owning simulation.
- `request` accepts one active action per source; exclusive targets are
  reserved against other active claims. Non-exclusive actions may share a
  target. Requests do not commit. `step` advances exactly one fixed tick;
  revalidates the same target through the marker; `cancel` ends an action.
  Rejected/cancelled pre-marker actions cause zero effects; the marker is
  consumed exactly once and host returns true only for an accepted effect.
  After commit, ending/cancelling the presentation never undoes gameplay.
  Host handlers must be atomic; exceptions propagate and the consumed
  action is not retried. Read-only callbacks may not mutate the runtime.
- `action(sourceId)` reports read-only progress for the existing gesture
  sampler. Events carry `phase, sourceId, targetId, actionId, token, tick,
  position` and optional reason. `started`, `committed`, `cancelled`,
  `ended` are a bounded presentation queue; audio/animation never determine
  effects, and dropping an event cannot replay a commit.
- Ownership, mode switches, death, input loss, streaming, and saved state
  belong to the host. It must cancel/dispose on removal. This module does
  not own a physics world, inventory, checkpoint, shader or UI, nor add
  an independent clock.

## Studio pilot

In **Jogar no mundo**, press **E** while facing a grounded, solid dynamic
block or sphere within the prompt range. The existing native character query
checks the same colliders used by capsule movement. On tick 9 the host applies
one bounded impulse through the existing `rigidWorld`, with no direct
position write; collider and view read the body's resulting pose. Walking
into a body still uses the existing contact path. E in edit mode remains
the gizmo rotate shortcut; blur/exit/reset clears the pending interaction.
Authored document/undo/export v1 are unchanged. This pilot is not hand/mesh
contact, pickup/drop, a hinged door or a new Divina action.

Next: migrate existing game-specific interaction dispatch into consumers
without changing precedence, prompts, values or saves. A separate bounded
kinematic mechanism adapter can support doors/levers with safe blocked closure.

## Divina migration (#132 second increment)

The game now calls the same engine lifecycle for native E prompts and commits.
The game adapter owns the original planar range/strict cone, precedence,
authored objective priority and duel-device LOS; no extra LOS requirement is
added where the original action did not have one. Projecting interaction
anchors onto the game's X/Z plane is deliberate: height was not a legacy
selection condition. The original immediate E action has a one-tick marker
on the input-command timeline, without advancing the world/climate or adding
a frame delay. Each accepted key edge reserves, revalidates and commits once.
The existing input controller ignores OS key repeats. No pending actions
persist across chapter load or seamless adoption.

The game owns the original fixed 1.2 m crate movement, swept collision/bank
guard and environment snapshot/index invalidation. The boat still uses its
existing Mount controller, river movement and blocked-disembark handling;
mount removes it from solids and dismount restores the same collider exactly
once. Dialogues, stars, ordered ritual, duel device, atlas and locked passage
retain their original rules and text. No save format or Studio document
changed. Generic physical constraints/doors and a Titanic boarding action
are future extensions, not required to migrate these two real consumers.
