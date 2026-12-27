import { advanceAgent } from '../navigation.js'
import { fixedStep } from '../core.js'
import { behaviorCommands, check } from './contract.js'

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
// One adapter per bound actor. The planner is shared; begin() once per world
// tick, before stepping in stable order. Do not fall through a missing route.
export function behaviorMovement({ actor, visit, body, controller, planner, index, stallTicks = 45 }) {
  check(Number.isInteger(stallTicks) && stallTicks > 0 && Number.isInteger(index) && index >= 0, 'movement')
  const target = { x: 0, z: 0 }
  let edge = 0,
    stalled = 0,
    closed = false,
    last = 0
  function invalidate() {
    body.navigation = null
    body.plan = null
    stalled = 0
  }
  function step(intent) {
    check(
      !closed && intent.actor === actor && intent.visit === visit && intent.tick > last,
      'movement binding',
    )
    last = intent.tick
    if (edge !== intent.edge) {
      edge = intent.edge
      invalidate()
    }
    const { goal, kind, radius, speed } = intent,
      mode = behaviorCommands[kind]
    function stay(status, reason) {
      controller.step(body, fixedStep, { dx: 0, dz: 0 })
      return { status, reason }
    }
    if (!goal || ['look', 'action'].includes(mode)) return stay(intent.status, intent.reason)
    const d = dist(body, goal)
    if (d <= radius)
      return stay(['route', 'region', 'live'].includes(mode) ? 'running' : 'completed', 'arrived')
    Object.assign(target, goal)
    const waypoint = planner.waypoint(body, target, index),
      path = body.navigation
    if (!path || path.target !== target || dist(path, target) > 0.75) return stay('running', 'deferred')
    if (!path.points.length) return stay('rejected', 'no-route')
    const x = body.x,
      z = body.z
    advanceAgent(controller, body, waypoint, fixedStep, { speed, range: 0, index })
    stalled = Math.hypot(body.x - x, body.z - z) < speed * fixedStep * 0.1 ? stalled + 1 : 0
    if (stalled >= stallTicks) {
      invalidate()
      return { status: 'rejected', reason: 'blocked' }
    }
    return { status: 'running', reason: 'moving' }
  }
  return Object.freeze({
    step,
    invalidate,
    dispose() {
      closed = true
      invalidate()
    },
  })
}
