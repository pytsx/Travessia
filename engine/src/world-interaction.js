// Contextual interactions select intent, not gameplay effects. The host owns
// state, collision queries, animations and the single authoritative commit.
import { angle, turn } from './physics.js'

const finite = Number.isFinite
const id = value => (typeof value === 'string' && value.length > 0 && value.length <= 128) ||
  (Number.isSafeInteger(value) && value >= 0)
const pose = point => point && [point.x, point.y, point.z].every(finite)
const positionOf = ({ x, y, z }) => Object.freeze({ x, y, z })
const compareIds = (a, b) => {
  const x = typeof a + ':' + a, y = typeof b + ':' + b
  return x < y ? -1 : x > y ? 1 : 0
}
const actionKey = /^[a-z][a-z0-9-]*$/
const reason = why => Object.freeze({ accepted: false, reason: why })

export function defineInteractionActions(definitions) {
  const result = Object.create(null)
  if (!Array.isArray(definitions) || !definitions.length)
    throw new TypeError('Invalid interaction catalog')
  for (const def of definitions) {
    if (!def) throw new TypeError('Invalid interaction action')
    const { id: key, range, halfAngle, height, durationTicks, commitTick,
      priority = 0, exclusive = true } = def
    if (typeof key !== 'string' || !actionKey.test(key) || Object.hasOwn(result, key) ||
        ![range, height, halfAngle].every(n => finite(n) && n > 0) || halfAngle > Math.PI ||
        !Number.isSafeInteger(durationTicks) || durationTicks < 1 || durationTicks > 3600 ||
        !Number.isSafeInteger(commitTick) || commitTick < 1 || commitTick > durationTicks ||
        !Number.isSafeInteger(priority) || Math.abs(priority) > 1e6 || typeof exclusive !== 'boolean')
      throw new TypeError('Invalid interaction action: ' + key)
    result[key] = Object.freeze({ id: key, range, halfAngle, height, durationTicks, commitTick, priority, exclusive })
  }
  return Object.freeze(result)
}

// Pure reach query shared by the authoring probe and the fixed-tick resolver.
// Visibility, authorization and reservations remain with the live host.
export function interactionGeometry(source,position,def){
  if(!pose(source)||!pose(position)||!finite(source.yaw))return null
  const distance=Math.hypot(position.x-source.x,position.z-source.z)
  if(distance>def.range||Math.abs(position.y-source.y)>def.height)return null
  const bearing=distance>1e-7?Math.abs(turn(source.yaw,angle(source,position))):0
  return bearing<=def.halfAngle?{distance,bearing}:null
}

// Nearest point on a solid upright box or cylinder, in world coordinates.
// Callers pass the registered collision dimensions, never render bounds.
export function interactionSurface(from,body){
  const dx=from.x-body.x,dz=from.z-body.z
  const y=Math.max(body.bottom,Math.min(body.top,from.y))
  if(body.halfX){
    const c=Math.cos(body.yaw||0),s=Math.sin(body.yaw||0)
    const x=Math.max(-body.halfX,Math.min(body.halfX,dx*c-dz*s))
    const z=Math.max(-body.halfZ,Math.min(body.halfZ,dz*c+dx*s))
    return {x:body.x+x*c+z*s,y,z:body.z+z*c-x*s}
  }
  const ratio=Math.min(1,body.r/(Math.hypot(dx,dz)||1))
  return {x:body.x+dx*ratio,y,z:body.z+dz*ratio}
}
export function worldInteractions({ actions, actor, candidates, authorize, visible, commit,
  actorCapacity = 128, targetCapacity = 256, eventCapacity = 256 }) {
  if (!actions || Object.values(actions).length === 0 ||
      ![actor, candidates, authorize, visible, commit].every(fn => typeof fn === 'function') ||
      ![actorCapacity, targetCapacity, eventCapacity].every(n => Number.isSafeInteger(n) && n > 0 && n <= 4096))
    throw new TypeError('Invalid interaction host')
  // Revalidate and copy descriptors, so callers cannot mutate active rules.
  const catalog = defineInteractionActions(Object.values(actions))
  const requests = new Map(), active = new Map(), reservations = new Map(), participantCounts = new Map()
  const events = []
  let tick = 0, serial = 0, busy = false, disposed = false
  const available = () => {
    if (disposed) throw new Error('Interactions disposed')
    if (busy) throw new Error('Recursive interaction mutation')
  }

  function scan(sourceId, wanted) {
    if (!id(sourceId)) return null
    const source = actor(sourceId)
    if (!pose(source) || !finite(source.yaw)) return null
    const choices = candidates(sourceId)
    if (!Array.isArray(choices) || choices.length > targetCapacity)
      throw new RangeError('Interaction target capacity')
    let best = null
    const seen = new Set()
    for (const target of choices) {
      const def = catalog[target?.actionId], priority = target?.priority ?? 0
      if (!def || !id(target?.id) || !pose(target.position) || !Number.isSafeInteger(priority) || Math.abs(priority) > 1e6 ||
          (wanted && (target.id !== wanted.targetId || def.id !== wanted.actionId))) continue
      const pair = typeof target.id + ':' + target.id + '|' + def.id
      if (seen.has(pair)) throw new TypeError('Duplicate interaction target/action')
      seen.add(pair)
      const position = target.position
      const geometry=interactionGeometry(source,position,def)
      if(!geometry)continue
      const {distance,bearing}=geometry
      const owner = reservations.get(target.id)
      if (owner != null && owner !== sourceId) continue
      const self = active.get(sourceId)?.targetId === target.id ? 1 : 0
      if (def.exclusive && (participantCounts.get(target.id) ?? 0) > self) continue
      // These queries must be read-only. Check visibility only after cheap geometry.
      if (authorize(sourceId, target, def) !== true || visible(sourceId, source, target) !== true) continue
      const rank = def.priority + priority
      const cost = distance + .85 * bearing
      if (best && (rank < best.rank || (rank === best.rank &&
          (cost > best.cost || (cost === best.cost &&
            (compareIds(target.id, best.target.id) > 0 ||
             (target.id === best.target.id && def.id >= best.def.id))))))) continue
      best = { target, def, rank, cost }
    }
    return best
  }
  const select = choice => choice ? Object.freeze({ targetId: choice.target.id, actionId: choice.def.id,
    position: positionOf(choice.target.position) }) : null

  function signal(action, phase, why, position = action.position) {
    if (events.length === eventCapacity) events.shift() // Presentation queue only; never a gameplay effect.
    events.push(Object.freeze({ phase, sourceId: action.sourceId, targetId: action.targetId,
      actionId: action.actionId, token: action.token, tick,
      position: positionOf(position), ...(why ? { reason: why } : {}) }))
  }
  function clear(action) {
    active.delete(action.sourceId)
    const remaining = participantCounts.get(action.targetId) - 1
    if (remaining) participantCounts.set(action.targetId, remaining)
    else participantCounts.delete(action.targetId)
    if (reservations.get(action.targetId) === action.sourceId) reservations.delete(action.targetId)
  }
  function end(action, why) {
    clear(action)
    signal(action, action.committed ? 'ended' : 'cancelled', why)
  }
  function request(sourceId, sequence, choice) {
    available()
    if (!id(sourceId) || !Number.isSafeInteger(sequence) || sequence < 1)
      throw new TypeError('Invalid interaction intent')
    if (requests.has(sourceId) && sequence <= requests.get(sourceId)) return reason('duplicate')
    if (!requests.has(sourceId) && requests.size >= actorCapacity) return reason('capacity')
    // Consume even denied intents. A held/retried key or stale network input
    // cannot create an effect when the actor later approaches the target.
    requests.set(sourceId, sequence)
    if (active.has(sourceId)) return reason('busy')
    if (!choice || !id(choice.targetId) || typeof choice.actionId !== 'string') return reason('no-target')
    busy = true
    try {
      const result = scan(sourceId, choice)
      if (!result) return reason('unavailable')
      const selected = select(result)
      const action = { ...selected, sourceId, token: ++serial, start: tick, def: result.def, committed: false }
      active.set(sourceId, action)
      participantCounts.set(action.targetId, (participantCounts.get(action.targetId) ?? 0) + 1)
      if (action.def.exclusive) reservations.set(action.targetId, sourceId)
      signal(action, 'started')
      return Object.freeze({ accepted: true, token: action.token })
    } finally { busy = false }
  }
  function step(next) {
    available()
    if (next !== tick + 1) throw new RangeError('Interaction tick must advance exactly once')
    tick = next
    busy = true
    try {
      for (const action of active.values()) {
        const elapsed = tick - action.start
        if (!action.committed) {
          const result = scan(action.sourceId, action)
          if (!result) { end(action, 'unavailable'); continue }
          if (elapsed >= action.def.commitTick) {
            // Mark before calling the host. Even a failing handler can never
            // be retried by this token (the host must commit atomically).
            action.committed = true
            let accepted
            try {
              accepted = commit(Object.freeze({ sourceId: action.sourceId, targetId: action.targetId,
                actionId: action.actionId, token: action.token, tick,
                position: positionOf(result.target.position) })) === true
            } catch (error) {
              clear(action)
              throw error
            }
            if (!accepted) {
              action.committed = false
              end(action, 'rejected')
              continue
            }
            signal(action, 'committed', null, result.target.position)
          }
        }
        if (elapsed >= action.def.durationTicks) end(action)
      }
    } finally { busy = false }
  }
  return Object.freeze({
    get tick() { return tick },
    resolve(sourceId) {
      available()
      busy = true
      try { return select(scan(sourceId)) } finally { busy = false }
    }, // Never reserves or executes.
    request, step,
    action(sourceId) {
      const action = active.get(sourceId)
      return action ? Object.freeze({ sourceId, targetId: action.targetId, actionId: action.actionId,
        token: action.token, committed: action.committed,
        progress: Math.min(1, (tick - action.start) / action.def.durationTicks) }) : null
    },
    cancel(sourceId, why = 'cancelled') {
      available()
      const action = active.get(sourceId)
      if (!action) return false
      end(action, why)
      return true
    },
    drainEvents() { available(); return events.splice(0) },
    dispose() {
      if (disposed) return
      available()
      active.clear(); reservations.clear(); participantCounts.clear(); requests.clear(); events.length = 0; disposed = true
    }
  })
}
