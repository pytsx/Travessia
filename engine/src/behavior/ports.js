import { check, validId } from './contract.js'
// Explicit host projection. Never send a live session or attributes into a recipe.
export function behaviorInputs({ attributes, actor, read = [], climate, warning }) {
  const facts = Object.create(null)
  check(Array.isArray(read) && read.length <= 32, 'attribute projection')
  if (read.length) {
    const row = attributes.inspect(actor)
    for (const key of read) {
      check(validId(key), 'attribute name')
      if (row && Object.hasOwn(row.attributes, key)) facts[key] = row.attributes[key].effective
    }
  }
  for (const key of ['rain', 'storm', 'flash', 'thunder'])
    if (Number.isFinite(climate?.[key])) facts[key] = climate[key]
  if (typeof warning === 'boolean') facts.warning = warning
  return facts
}

// Per-entity adapter only. Ownership, channel conflicts and marker authority
// stay in actionRuntime. The host issues monotonically increasing edge IDs.
export function behaviorActions({ actor, visit, runtime, resolve, nextEdge, canInterrupt }) {
  let handle = null,
    edge = 0,
    lastTick = 0,
    closed = false
  function release() {
    handle?.dispose()
    handle = null
  }
  function interrupt(request) {
    if (!handle) return true
    const current = handle.inspect()
    if (current.state === 'recovering') return 'recovering'
    if (canInterrupt?.(request, current) !== true) return false
    handle.cancel('transition')
    if (handle.inspect().state === 'recovering') return 'recovering'
    release()
    return true
  }
  function apply(intent) {
    check(
      !closed && intent.actor === actor && intent.visit === visit && intent.tick > lastTick,
      'action binding',
    )
    lastTick = intent.tick
    if (intent.kind !== 'request' || intent.status !== 'running') {
      release()
      return 'cancelled'
    }
    if (intent.edge !== edge) {
      check(!handle && intent.edge > edge, 'action reservation')
      edge = intent.edge
      const binding = resolve(intent)
      if (!binding || binding.input.actor !== actor) return 'rejected'
      const { plan, input, facts, occupied } = binding
      handle = runtime.start(plan, input, { facts, occupied, edge: nextEdge() })
    } else if (handle?.inspect().state === 'recovering') {
      // The composer alone advances the release curve. A cancelled action
      // cannot rebind a plan or send a marker during this interval.
      handle.tick()
    } else if (handle) {
      const binding = resolve(intent)
      if (!binding || binding.input.actor !== actor) {
        release()
        return 'rejected'
      }
      handle.tick(1, binding.facts)
    }
    if (!handle) return 'rejected'
    const { state, reason } = handle.inspect()
    if (state === 'recovering') return 'running'
    if (['denied', 'unavailable', 'resource'].includes(reason)) {
      release()
      return 'rejected'
    }
    if (state === 'running' || state === 'paused') return 'running'
    release()
    return state === 'finished' ? 'completed' : 'cancelled'
  }
  return Object.freeze({
    apply,
    interrupt,
    dispose() {
      closed = true
      release()
    },
  })
}
