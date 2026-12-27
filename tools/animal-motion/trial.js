import { createWorld, fixedStep } from '../../engine/src/core.js'
import { terrainGrid } from '../../engine/src/terrain.js'
import { advanceAgent } from '@travessia/engine/navigation'
import { characterWorld } from '@travessia/engine/character-controller'
import { createQuadruped } from '../../engine/src/creatures/quadruped.js'
import fox from '../creatures/fox.json' with { type: 'json' }
import dog from './mountain-dog.json' with { type: 'json' }
import light from './fox-motion.json' with { type: 'json' }
import heavy from './dog-motion.json' with { type: 'json' }
import course from './course.json' with { type: 'json' }

export const animals = { fox: { recipe: fox, profile: light }, dog: { recipe: dog, profile: heavy } }
export const duration = course.sequence.reduce((n, s) => n + s.ticks, 0)
export const terrains = {
  flat: () => 0,
  slope: (x, z) => 0.18 * z,
  uneven: (x, z) => 0.045 * Math.sin(3 * z) + 0.022 * Math.sin(4 * x + z) + 0.018 * Math.cos(5 * z - 2 * x),
}

// One real capsule and one clock. Both presentations observe exactly the same
// resolved sample. Jump is forwarded once to the engine's public step method.
export function trial({
  animal = 'fox',
  terrain = 'flat',
  solids = [],
  baseline,
  factories = [createQuadruped],
  origin = { x: 0, z: -0.92, yaw: 0 },
  sequence = course.sequence,
} = {}) {
  const spec = animals[animal]
  const field = terrainGrid(5, 80, terrains[terrain])
  const controller = characterWorld(field, { height: 0.81, jumpSpeed: 2.13 })
  controller.sync(solids)
  const actor = { x: origin.x, z: origin.z, y: 0, r: 0.19, vy: 0, grounded: true }
  const goal = { x: 0, z: 0 }
  const views = factories.map((factory) => factory({ ...spec, floor: field.height }))
  if (baseline) views.unshift(baseline({ recipe: fox, floor: field.height }))
  let jump = false,
    yaw = origin.yaw,
    tick = 0,
    index = 0,
    cancel = false,
    manual = null
  const forward = {
    step(body, dt, delta) {
      controller.step(body, dt, { ...delta, jump })
    },
  }
  const frame = { actor, dt: fixedStep, yaw }
  const states = views.map((v) => v.apply(frame))
  const input = { gaze: 0, label: sequence[0].label, requested: 0 }
  const world = createWorld([
    {
      step(dt) {
        const cue = cancel ? {} : (manual ?? sequence[index])
        const speed =
          cue.from === undefined
            ? (cue.speed ?? 0)
            : cue.from + ((cue.speed - cue.from) * tick) / (cue.ticks - 1)
        input.label = cancel ? 'Cancelamento' : cue.label
        input.requested = speed
        const direction = yaw + (cue.turn ?? 0) / (cue.ticks ?? 60)
        goal.x = cue.follow ? actor.x + Math.sin(direction) : (cue.x ?? actor.x)
        goal.z = cue.follow ? actor.z + Math.cos(direction) : (cue.z ?? actor.z)
        input.direction = speed ? Math.atan2(goal.x - actor.x, goal.z - actor.z) : null
        jump = !!cue.jump && (manual !== null || tick === 0)
        if (manual) manual.jump = false
        advanceAgent(forward, actor, goal, dt, { speed, range: 0, index: 0, axis: -1 })
        if (cue.turn) yaw += cue.turn / (cue.ticks ?? 60)
        Object.assign(frame, {
          yaw,
          dt,
          posture: cue.posture,
          cancel,
          shift: cue.shift,
          imbalance: cue.imbalance,
          gaze: (cue.gaze ?? 0) + input.gaze,
        })
        for (const v of views) v.apply(frame)
        if (!cancel && !manual && ++tick >= cue.ticks) {
          tick = 0
          index = (index + 1) % sequence.length
        }
      },
      dispose() {
        for (const v of views) v.dispose()
        controller.dispose()
      },
    },
  ])
  return {
    world,
    actor,
    input,
    field,
    views,
    states,
    frame,
    manual(cue) {
      manual = cue ? { ...cue } : null
      cancel = false
    },
    cancel(value = true) {
      cancel = value
    },
  }
}
