/**
 * @typedef {Readonly<{id:number}>} Entity Local handle. Never persist it as a save ID.
 * @typedef {{type:'created'|'removed',entity:Entity,value:unknown}} EntityEvent
 * @typedef {{step:(dt:number,world:ReturnType<typeof createWorld>)=>void|boolean,
 *            dispose?:()=>void}} System
 */
export const fixedStep = 1 / 60

// Shared boundary for fixed-tick hosts. A null result means that the
// existing remainder is not yet one tick; zero is a consumed tick.
// Keep each host's elapsed cap, reset and callback ownership separate.
export function consumeFixedStep(remainder) {
  if (!Number.isFinite(remainder) || remainder < 0) throw new RangeError('Invalid fixed-step remainder')
  return remainder + 1e-12 >= fixedStep ? Math.max(0, remainder - fixedStep) : null
}

/**
 * The caller owns component data. The world holds references only, never copies.
 * @param {System[]} systems
 * @param {{onEntity?:(event:EntityEvent)=>void}} options
 */
export function createWorld(systems = [], { onEntity } = {}) {
  const order = [...systems]
  if (order.some((s) => typeof s?.step !== 'function')) throw new TypeError('step')
  if (onEntity != null && typeof onEntity !== 'function') throw new TypeError('onEntity')
  const entities = new Map()
  let sequence = 0,
    ticks = 0,
    remainder = 0
  let paused = false,
    closed = false,
    busy = false

  function remove(entity) {
    if (!entities.has(entity)) return false
    const value = entities.get(entity)
    entities.delete(entity)
    onEntity?.({ type: 'removed', entity, value })
    return true
  }
  const world = {
    get ticks() {
      return ticks
    },
    get size() {
      return entities.size
    },
    get disposed() {
      return closed
    },
    create(value) {
      if (closed) throw new Error('World disposed')
      const entity = Object.freeze({ id: ++sequence })
      entities.set(entity, value)
      onEntity?.({ type: 'created', entity, value })
      return entity
    },
    get(entity) {
      return entities.get(entity)
    },
    remove,
    pause(active = true) {
      paused = active
      if (paused) remainder = 0
    },
    step(dt) {
      if (closed || paused) return 0
      if (busy) throw new Error('Recursive world step')
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Invalid elapsed seconds')
      busy = true
      const start = ticks
      remainder += Math.min(dt, 0.12)
      try {
        // Allow for rounding at exact tick boundaries, e.g. three 1/120 s frames.
        let next
        while ((next = consumeFixedStep(remainder)) !== null) {
          remainder = next
          ticks++
          for (let i = 0; i < order.length; i++) {
            if (order[i].step(fixedStep, world) === false || paused || closed) {
              remainder = 0
              return ticks - start
            }
          }
        }
        return ticks - start
      } finally {
        busy = false
      }
    },
    dispose() {
      if (closed) return
      closed = true
      remainder = 0
      const errors = []
      for (const entity of entities.keys()) {
        try {
          remove(entity)
        } catch (err) {
          errors.push(err)
        }
      }
      for (let i = order.length - 1; i >= 0; i--) {
        try {
          order[i].dispose?.()
        } catch (err) {
          errors.push(err)
        }
      }
      order.length = 0
      if (errors.length) throw new AggregateError(errors, 'World disposal failed')
    },
  }
  return world
}
