import { createWorld, fixedStep, turn, defineInteractionActions, worldInteractions } from '@travessia/engine'
import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import { createNavigationMesh, navigationGeometry, routePlanner } from '@travessia/engine/navigation'
import { behaviorBatch, compileBehavior, createBehavior } from '@travessia/engine/behavior'
import { behaviorMovement } from '@travessia/engine/behavior/navigation'
import { createQuadruped } from '../../engine/src/creatures/quadruped.js'
import { animals } from '../animal-motion/trial.js'
import patrol from './patrol.json' with { type: 'json' }
import avoid from './avoid.json' with { type: 'json' }
export const defaults = [patrol, avoid]
export const wall = { id: 'wall', x: -1.85, z: -1.1, halfX: 0.32, halfZ: 1.17, bottom: 0, top: 1.18 }
export const bell = { x: -0.2, y: 0.52, z: -1.3 }
const field = { height: () => 0 }
export async function session(recipes = defaults, { automatic = true, receive = true, onTick } = {}) {
  recipes.forEach(compileBehavior)
  await prepareCharacters()
  const mesh = await createNavigationMesh({
    ...navigationGeometry(field, [wall], { extent: 8, spacing: 0.2 }),
    cellSize: 0.15,
    radius: 0.29,
    height: 0.85,
  })
  if (!mesh) throw Error('Detour')
  const planner = routePlanner(mesh, field, { agents: 2, queries: 2 })
  const controller = characterWorld(field, { extent: 8, resolution: 32, height: 0.8 })
  controller.sync([wall])
  const sensors = behaviorBatch({ budget: 1 })
  const agents = ['dog', 'fox'].map((id, index) => {
    const body = {
      id,
      x: index ? 2 : -3.6,
      z: index ? -1.25 : 1.7,
      y: 0,
      yaw: index ? -Math.PI / 2 : 0,
      vy: 0,
      grounded: true,
      r: 0.23,
    }
    const binding = { actor: id, visit: 'yard', seed: 205, home: body }
    const rig = createQuadruped({ ...animals[id], floor: field.height })
    const yaw = Math.PI - body.yaw
    const behavior = createBehavior(recipes[index], binding)
    const movement = behaviorMovement({ ...binding, body, controller, planner, index })
    return {
      id,
      body,
      rig,
      yaw,
      behavior,
      movement,
      state: rig.apply({ actor: body, dt: fixedStep, yaw }),
      trail: [],
      intent: null,
    }
  })
  const eye = (p) => ({ x: p.x, y: 0.54, z: p.z })
  let events = [],
    struck = -500,
    sequence = 0,
    rays = 0,
    warning = false
  const clear = (a, b) => {
    rays++
    return controller.clearSegment(eye(a), eye(b))
  }
  // A bell stroke is a revalidated native interaction. Hearing observes
  // the commit even with muted audio, never the presentation queue.
  const interactions = worldInteractions({
    actions: defineInteractionActions([
      { id: 'ring', range: 1, height: 1, halfAngle: 1, durationTicks: 12, commitTick: 4 },
    ]),
    actor: () => ({ ...bell, z: bell.z + 0.52, yaw: 0 }),
    candidates: () => [{ id: 'bell', actionId: 'ring', position: bell }],
    visible: (_, a, b) => controller.clearSegment(a, b.position),
    authorize: (_, target) => target.id === 'bell',
    commit(e) {
      struck = e.tick
      if (receive) events.push({ kind: 'sound', sourceId: e.targetId, position: e.position, radius: 8 })
      return true
    },
  })
  function ring() {
    return interactions.request('keeper', ++sequence, interactions.resolve('keeper')).accepted
  }
  const world = createWorld([
    {
      step(dt, w) {
        if (automatic && w.ticks % 840 === 69) ring()
        interactions.step(w.ticks)
        planner.begin()
        const intents = sensors.step(
          agents.map(({ body, behavior }, i) => ({
            behavior,
            frame: {
              self: body,
              capabilities: ['rest', 'alert'],
              events: i ? [] : events,
              target: i ? agents[0].body : null,
              clear,
              inputs: { warning },
            },
          })),
        )
        events = []
        warning = false
        for (const [i, a] of agents.entries()) {
          const intent = (a.intent = intents[i]),
            body = a.body
          const result = (a.result = a.movement.step(intent))
          if (result.status !== 'running') a.behavior.feedback(intent, result.status, result.reason)
          const face =
            intent.goal && ['alert', 'observe'].includes(intent.kind)
              ? Math.atan2(intent.goal.x - body.x, intent.goal.z - body.z)
              : Math.PI - body.yaw
          if (body.moving > 0.03 || (intent.goal && ['alert', 'observe'].includes(intent.kind))) {
            a.yaw += Math.max(-0.048, Math.min(0.048, turn(a.yaw, face)))
          }
          a.rig.apply({ actor: body, yaw: a.yaw, dt, posture: intent.capability ?? 'stand' })
          if (w.ticks % 3 === 0) {
            a.trail.push({ x: body.x, z: body.z })
            if (a.trail.length > 62) a.trail.shift()
          }
        }
        onTick?.(agents)
      },
      dispose() {
        for (const a of agents) {
          a.behavior.dispose()
          a.movement.dispose()
          a.rig.dispose()
        }
        interactions.dispose()
        controller.dispose()
        planner.dispose()
      },
    },
  ])
  for (const a of agents) world.create(a.body)
  return {
    agents,
    world,
    ring,
    warn() {
      warning = true
    },
    get struck() {
      return struck
    },
    stats: () => ({ ...sensors.stats(), ...planner.stats, rays }),
  }
}
