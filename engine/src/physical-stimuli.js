import { fixedStep } from './core.js'
import { attributeLimits, data, fields, freeze, integer } from './attributes/contract.js'

export const stimulusLimits = Object.freeze({
  eventsPerTick: 64, operations: attributeLimits.operations, durationTicks: attributeLimits.duration,
  coordinateM: 1e6, radiusM: 32, massKg: 1e6, speedMps: 1e4, impulseNs: 1e8, energyJ: 1e9,
  tick: 2 ** 40,
})
const limits = stimulusLimits
const validId = s => typeof s === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,63}$/.test(s)
const range = (x, max, min = 0) => Number.isFinite(x) && x >= min && x <= max
const vector = v => Array.isArray(v) && v.length === 3 && v.every(n => range(Math.abs(n), limits.coordinateM) && typeof n === 'number')
const canonical = new WeakSet()
const identity = s => s.sourceId + '/' + s.eventId
const check = ok => { if (!ok) throw RangeError('Invalid physical stimulus') }

// One effective normal component brought to rest, or a known energy packet.
// Never add impulse, heat and work as independent damage/energy channels.
export function physicalStimulus(input) {
  if (canonical.has(input)) return input
  const s = data(input, 32)
  const motion = Object.hasOwn(s, 'massKg')
  const thermal = s.mode === 'thermal' || s.mode === 'thermal-extraction'
  const source = thermal ? ['heatJ'] : motion ?
    ['massKg', Object.hasOwn(s, 'speedMps') ? 'speedMps' : 'impulseNs'] : ['energyJ']
  fields(s, 'stimulus', ['version', 'sourceId', 'eventId', 'tick', 'positionM', 'direction',
    'shape', 'radiusM', 'durationTicks', 'mode', ...source])
  check(s.version === 1 && validId(s.sourceId) && validId(s.eventId) && integer(s.tick, 1, limits.tick) &&
    vector(s.positionM) && vector(s.direction) && Math.abs(Math.hypot(...s.direction) - 1) <= 1e-6 &&
    s.shape === 'sphere' && range(s.radiusM, limits.radiusM, .001) &&
    integer(s.durationTicks, 0, limits.durationTicks) && (thermal || s.mode === 'impact'))
  let energyJ = thermal ? s.heatJ : s.energyJ, speedMps = null, impulseNs = null
  if (motion) {
    check(range(s.massKg, limits.massKg, 1e-6))
    if (Object.hasOwn(s, 'speedMps')) {
      speedMps = s.speedMps
      impulseNs = s.massKg * speedMps
    } else {
      impulseNs = s.impulseNs
      speedMps = impulseNs / s.massKg
    }
    check(range(speedMps, limits.speedMps) && range(impulseNs, limits.impulseNs))
    energyJ = .5 * s.massKg * speedMps ** 2
  }
  check(range(energyJ, limits.energyJ))
  // Canonical order independent of input key order. Provenance is not a force.
  const result = freeze({ version: 1, sourceId:s.sourceId, eventId:s.eventId, tick:s.tick,
    positionM:s.positionM, direction:s.direction, shape:s.shape, radiusM:s.radiusM,
    durationTicks:s.durationTicks, mode:s.mode, massKg:s.massKg ?? null, speedMps, impulseNs,
    energyJ, heatJ:thermal ? energyJ : 0 })
  canonical.add(result)
  return result
}

// Use only the committed projectile envelope or an equivalent authoritative
// contact. Never raycast again or infer mass from an artist's scale.
export function contactStimulus({ contactId, point, contactPoint }, emission) {
  const at=contactPoint??point
  return physicalStimulus({ ...emission, eventId: contactId, positionM: [at.x, at.y, at.z] })
}

// One batch per fixed step. Reject ambiguous duplicate payloads before dispatch.
// The receiving capability owns admission, effects and persistent world mutation.
export function orderedStimuli(inputs, tick) {
  check(integer(tick, 1, limits.tick) && Array.isArray(inputs) && inputs.length <= limits.eventsPerTick)
  const group = new Map()
  for (const input of inputs) {
    const s = physicalStimulus(input), key = identity(s)
    check(s.tick === tick)
    if (group.has(key) && JSON.stringify(group.get(key)) !== JSON.stringify(s))
      throw RangeError('Conflicting physical contact')
    group.set(key, s)
  }
  return Object.freeze([...group.keys()].sort().map(key => group.get(key)))
}

// As with attributeSession, remember accepted operation IDs for the save's
// lifetime. Never evict old receipts to accommodate a replay.
export function physicalStimulusSystem({ collect, receive, checkpoint = { version:1, tick:0, seen:[] } }) {
  const saved = data(checkpoint, limits.operations + 8)
  fields(saved, 'stimuli', ['version','tick','seen'])
  check(typeof collect === 'function' && (receive === undefined || typeof receive === 'function') &&
    saved.version === 1 && integer(saved.tick, 0, limits.tick) && Array.isArray(saved.seen) &&
    saved.seen.length <= limits.operations && new Set(saved.seen).size === saved.seen.length &&
    saved.seen.every(key => typeof key === 'string' && key.split('/').length === 2 && key.split('/').every(validId)))
  const seen = new Set(saved.seen)
  let tick = saved.tick, clock, last = 0, busy = false, results = []
  return Object.freeze({
    step(dt, world) {
      check(!busy && dt === fixedStep && world?.ticks === last + 1 && (!clock || world === clock) &&
        tick < limits.tick)
      busy = true
      // createWorld consumes this fixed tick even when a system throws. Keep
      // our clock aligned, and never expose the preceding tick's receipts.
      clock = world
      last = world.ticks
      tick++
      results = []
      try {
        const batch = orderedStimuli(collect(tick), tick)
        for (const s of batch) {
          const key = identity(s)
          const reason = !receive ? 'unsupported' : seen.has(key) ? 'duplicate' :
            seen.size >= limits.operations ? 'quota' : null
          if (reason) {
            results.push({ key, status:'denied', reason })
            continue
          }
          try {
            const result = receive(s)
            if (result?.status === 'committed') seen.add(key)
            results.push({ key, status:result?.status ?? 'denied', reason:result?.reason })
          } catch (err) {
            // Admission is atomic at each receiver. A thrown receipt cannot
            // authorize a commit; preserve the committed prefix and stop.
            results.push({ key, status:'failed', reason:'receiver-threw' })
            throw err
          }
        }
      } finally { busy = false }
    },
    get results() { return results.map(r => ({ ...r })) },
    checkpoint() {
      if (busy) throw Error('Physical tick in progress')
      return { version:1, tick, seen:[...seen].sort() }
    },
  })
}
