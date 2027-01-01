import { checkpointJSON, checkpointChecksum, checkpointStorage } from '../checkpoint-storage.js'
import {
  attributeLimits as limits,
  compileAttributes,
  check,
  data,
  fields,
  integer,
  id,
} from './contract.js'
import { initial, maxTick, reserved, request, token, order } from './state.js'

export const fingerprint = (plan) => checkpointChecksum(checkpointJSON(plan.recipe))
function list(a, n) {
  check(Array.isArray(a) && a.length <= n, 'checkpoint quota')
  return a
}
export function decode(plan, session, payload) {
  const s = data(payload, 24000)
  fields(s, 'checkpoint', [
    'version',
    'recipeId',
    'session',
    'tick',
    'paused',
    'seen',
    'retired',
    'entities',
  ])
  check(
    s.version === 1 && s.recipeId === fingerprint(plan) && s.session === session && id(session),
    'checkpoint scope',
  )
  check(integer(s.tick, 0, maxTick) && typeof s.paused === 'boolean', 'checkpoint clock')
  const seen = new Set(list(s.seen, limits.operations)),
    ids = new Set(list(s.retired, limits.operations))
  check(
    seen.size === s.seen.length &&
      s.seen.every(token) &&
      ids.size === s.retired.length &&
      s.retired.every(id),
    'checkpoint ids',
  )
  list(s.entities, limits.entities)
  check(s.entities.length + ids.size <= limits.operations, 'checkpoint entity quota')
  for (const row of s.entities) {
    fields(row, 'entity', ['id', 'current', 'active', 'holds'])
    check(id(row.id) && !ids.has(row.id), 'entity id')
    ids.add(row.id)
    fields(row.current, 'current', Object.keys(plan.attributes))
    initial(plan, row.current)
  }
  const live = new Set(s.entities.map((r) => r.id)),
    used = new Set()
  function identity(row, x) {
    check(x.target === row.id && live.has(x.source) && id(x.origin), 'checkpoint owner')
    for (const key of new Set([x.operation, x.instance ?? x.operation])) {
      check(seen.has(key) && !used.has(key), 'checkpoint operation')
      used.add(key)
    }
  }
  for (const row of s.entities) {
    const counts = new Map()
    for (const x of list(row.active, limits.active)) {
      fields(x, 'active', [
        'source',
        'target',
        'origin',
        'operation',
        'instance',
        'effect',
        'start',
        'strength',
      ])
      check(token(x.instance), 'checkpoint instance')
      identity(row, x)
      const e = plan.effects[x.effect]
      check(
        id(x.effect) && e && (e.stack === 'renew' || x.operation === x.instance),
        'checkpoint effect',
      )
      check(
        integer(x.start, Math.max(e.delay, s.tick - e.duration + 1), s.tick + e.delay),
        'checkpoint lifetime',
      )
      check(
        Number.isFinite(x.strength) &&
          x.strength > 0 &&
          x.strength <= e.intensity &&
          (e.resistance || x.strength === e.intensity),
        'checkpoint strength',
      )
      const count = (counts.get(e.id) ?? 0) + 1
      check(count <= (e.cap ?? 1), 'checkpoint stack')
      counts.set(e.id, count)
    }
    row.active.sort(order)
    for (const h of list(row.holds, limits.holds)) {
      fields(h, 'hold', ['source', 'target', 'origin', 'operation', 'end', 'attribute', 'amount'])
      identity(row, h)
      const { end, ...args } = h
      request(plan, { ...args, kind: 'reserve', session, duration: end - s.tick })
      check(integer(end, s.tick + 1, s.tick + limits.duration), 'checkpoint hold')
      check(
        reserved(row, h.attribute) <= row.current[h.attribute] - plan.attributes[h.attribute].min,
        'checkpoint funds',
      )
    }
  }
  return s
}
// Admission without a storage port or a mutable live attribute session.
// Use the same detached decoder as the runtime and checkpoint envelope.
export function validateAttributeCheckpoint(recipe, session, payload) {
  decode(compileAttributes(recipe), session, payload)
  return true
}
// No legacy aliases. Unknown schemas, recipes or sessions fail closed.
export function attributeCheckpoint(recipe, { storage, app, revision, session }) {
  const plan = compileAttributes(recipe)
  check(id(session), 'session')
  return checkpointStorage({
    storage,
    app,
    revision,
    schema: 'attributes',
    type: session,
    version: 1,
    validate(value) {
      decode(plan, session, value)
      return true
    },
  })
}

// A migration is explicit and in memory. Only additive changes are mechanically safe.
export function migrateAttributeCheckpoint(previous, recipe, session, payload) {
  const from = compileAttributes(previous),
    to = compileAttributes(recipe)
  const s = decode(from, session, payload)
  for (const kind of ['attributes', 'effects']) {
    for (const [key, value] of Object.entries(from[kind]))
      check(
        Object.hasOwn(to[kind], key) && checkpointJSON(value) === checkpointJSON(to[kind][key]),
        'incompatible ' + key,
      )
  }
  for (const row of s.entities) row.current = initial(to, row.current)
  s.recipeId = fingerprint(to)
  return decode(to, session, s)
}
