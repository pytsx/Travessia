// Neutral host fixture shared by the offline lab and native integration trial.
import { createWorld, locomotion } from '@travessia/engine'
import { characterWorld } from '@travessia/engine/character-controller'
import { attributeSession } from '@travessia/engine/attributes'

export function command(operation, kind, payload = {}) {
  return {
    session: 'trial',
    origin: 'station',
    source: 'unit',
    target: 'unit',
    operation,
    kind,
    ...payload,
  }
}

export function station(recipe, { wall = false } = {}) {
  const service = attributeSession(recipe, {
    session: 'trial',
    authorize: (r) => r.origin === 'station' && r.source === 'unit' && r.target === 'unit',
  })
  service.register('unit')
  const actor = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, r: 0.32, grounded: true }
  const controller = characterWorld({ height: () => 0, step: 16, resolution: 16 })
  controller.sync(
    wall
      ? [{ id: 'barrier', x: 0, z: -2, halfX: 3, halfZ: 0.15, top: 4, bottom: -1, shape: 'box' }]
      : [],
  )
  const world = createWorld([
    service,
    {
      step(dt) {
        const speed = service.inspect('unit')?.attributes.speed?.effective
        if (typeof speed !== 'number') return
        locomotion(actor, 0, 1, speed, dt)
        controller.step(actor, dt)
      },
      dispose() {
        controller.dispose()
      },
    },
  ])
  return {
    service,
    world,
    actor,
    pause(flag) {
      world.pause(flag)
      service.pause(flag)
    },
  }
}
