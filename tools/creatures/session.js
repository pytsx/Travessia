import { createWorld, fixedStep } from '../../engine/src/core.js'
import { characterWorld } from '@travessia/engine/character-controller'
import { advanceAgent } from '@travessia/engine/navigation'
import { createQuadruped } from '../../engine/src/creatures/quadruped.js'
import recipe from './fox.json' with { type: 'json' }
import drills from './drills.json' with { type: 'json' }

// The lab is the host. Only here do commands turn into navigation goals.
// World position comes back from the engine controller, including blocked motion.
export function createSession({ grade = 0, obstacles = [], start = -0.91, sequence = drills.sequence } = {}) {
  const field = { height: (x, z) => grade * z }
  const controller = characterWorld(field, { extent: 5, resolution: 16, height: 0.79 })
  controller.sync(obstacles)
  const actor = { x: 0, z: start, r: 0.19, y: 0, vy: 0, grounded: true }
  const pilot = createQuadruped({ recipe, floor: field.height })
  const goal = { x: 0, z: actor.z }
  let yaw = 0,
    index = 0,
    ticks = 0,
    canceled = false,
    disturbance = 0
  const options = { gaze: 0 }
  const state = pilot.apply({ actor, yaw, dt: fixedStep })
  const world = createWorld([
    {
      step(dt) {
        const cue = canceled ? {} : sequence[index]
        goal.z = cue.goal ?? actor.z
        advanceAgent(controller, actor, goal, dt, { speed: cue.speed ?? 0, range: 0, index: 0, axis: -1 })
        if (cue.turn) yaw += cue.turn / cue.ticks
        const imbalance = disturbance > 0 ? 1 : cue.imbalance
        if (disturbance > 0) disturbance--
        pilot.apply({
          actor,
          yaw,
          dt,
          posture: cue.posture,
          cancel: canceled && !imbalance,
          gaze: (cue.gaze ?? 0) + options.gaze,
          imbalance,
        })
        if (!canceled && ++ticks === cue.ticks) {
          index = (index + 1) % sequence.length
          ticks = 0
        }
      },
      dispose() {
        pilot.dispose()
        controller.dispose()
      },
    },
  ])
  return {
    world,
    pilot,
    actor,
    state,
    field,
    options,
    get cue() {
      return index
    },
    cancel() {
      canceled = true
      disturbance = 0
    },
    recover() {
      disturbance = 17
    },
    resume() {
      canceled = false
    },
  }
}
