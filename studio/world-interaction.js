// Studio is the first native consumer. The engine chooses/claims the action;
// this host decides what can be pushed, using the actual current Rapier body.
import { defineInteractionActions, worldInteractions } from '@travessia/engine'

const sourceId = 'player'
const actions = defineInteractionActions([{ id: 'push', range: 2.25, height: 1.15,
  halfAngle: Math.PI / 3, durationTicks: 18, commitTick: 9 }])

export function studioInteractions(sim, { actor, clearSegment }) {
  let sequence = 0, focus = null, committed = 0, cancelled = 0, lastTarget = null
  const interactions = worldInteractions({ actions, actor, actorCapacity: 1, targetCapacity: 120,
    candidates: id => sim.interactionTargets(actor(id), actions.push.range),
    authorize: (_, target) => sim.canPush(target.id),
    visible: (_, from, target) => clearSegment(from, target.position, target.id),
    commit: ({ targetId }) => sim.contextualPush(targetId, actor(sourceId))
  })
  function collect() {
    for (const event of interactions.drainEvents()) {
      if (event.phase === 'committed') { committed++; lastTarget = event.targetId }
      else if (event.phase === 'cancelled') cancelled++
    }
  }
  return {
    step(intent = false) {
      // Use the last shown prompt. If state changed, the engine rejects
      // the same target, rather than silently interacting with another object.
      if (intent) interactions.request(sourceId, ++sequence, focus)
      interactions.step(interactions.tick + 1)
      collect()
      focus = interactions.resolve(sourceId)
    },
    cancel() {
      interactions.cancel(sourceId, 'input-lost')
      collect()
      focus = null
    },
    get status() {
      const active = interactions.action(sourceId)
      const target = focus?.targetId
      const position = lastTarget == null ? null : sim.interactionPosition(lastTarget)
      return { target, active, committed, cancelled, lastTarget, position }
    },
    dispose() { interactions.dispose() }
  }
}
