import { clamp } from '../physics.js'
import {
  attributeLimits as limits,
  check,
  fields,
  id,
  integer,
  scalar,
  valueOfType,
} from './contract.js'

export const token = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,191}$/.test(s)
export const maxTick = 2 ** 40
const operations = {
  reserve: ['attribute', 'amount', 'duration'],
  consume: ['attribute', 'amount'],
  recover: ['attribute', 'amount'],
  settle: ['reservation'],
  release: ['reservation'],
  apply: ['effect'],
  cancel: ['instance'],
  set: ['attribute', 'value'],
}
export function request(plan, r) {
  check(id(r?.kind) && Object.hasOwn(operations, r.kind), 'kind')
  fields(r, 'request', [
    'session',
    'operation',
    'origin',
    'source',
    'target',
    'kind',
    ...operations[r.kind],
  ])
  check([r.session, r.origin, r.source, r.target].every(id) && token(r.operation), 'identity')
  if ('attribute' in r) {
    check(id(r.attribute) && Object.hasOwn(plan.attributes, r.attribute), 'attribute')
    const a = plan.attributes[r.attribute]
    if (r.kind === 'set') check(a.type !== 'resource' && a.override && valueOfType(a, r.value), 'set')
    else
      check(
        a.type === 'resource' &&
          scalar(r.amount) &&
          r.amount > 0 &&
          (a.round === 'none' || Number.isInteger(r.amount)),
        'amount',
      )
  }
  if (r.kind === 'reserve') check(integer(r.duration, 1, limits.duration), 'reservation duration')
  if (r.kind === 'apply') check(id(r.effect) && Object.hasOwn(plan.effects, r.effect), 'effect')
  if ('reservation' in r) check(token(r.reservation), 'reservation')
  if ('instance' in r) check(token(r.instance), 'instance')
}
export function regulate(a, n) {
  const v =
    a.round === 'nearest'
      ? Math.round(n)
      : a.round === 'floor'
        ? Math.floor(n)
        : a.round === 'ceil'
          ? Math.ceil(n)
          : n
  return clamp(v, a.min, a.max) || 0
}
export const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const phase = ['add', 'multiply', 'clamp', 'override']
export const order = (l, r) => compare(l.effect, r.effect) || compare(l.instance, r.instance)
export function values(plan, row, key, tick) {
  const a = plan.attributes[key],
    current = row.current[key]
  let effective = current
  const modifiers = []
  for (const entry of row.active) {
    const e = plan.effects[entry.effect],
      m = e.modifier
    if (
      m.attribute === key &&
      m.op !== 'recover' &&
      entry.start <= tick &&
      tick < entry.start + e.duration
    )
      modifiers.push({ instance: entry.instance, effect: e.id, strength: entry.strength, ...m })
  }
  modifiers.sort((l, r) => phase.indexOf(l.op) - phase.indexOf(r.op) || order(l, r))
  for (const m of modifiers) {
    if (m.op === 'add') effective += m.value * m.strength
    if (m.op === 'multiply') effective *= 1 + (m.value - 1) * m.strength
    if (m.op === 'clamp') effective = clamp(effective, m.min, m.max)
    if (m.op === 'override') effective = m.value
  }
  const result = {
    base: a.base,
    current,
    modifiers,
    effective: a.type === 'number' ? regulate(a, effective) : effective,
  }
  if (a.type === 'resource') {
    result.reserved = reserved(row, key)
    result.available = current - a.min - result.reserved
  }
  return result
}
export const reserved = (row, key) =>
  row.holds.reduce((sum, h) => sum + (h.attribute === key ? h.amount : 0), 0)
export function admission(plan, row, e, tick) {
  const read = (k) => values(plan, row, k, tick).effective
  if (e.immunity && read(e.immunity)) return { reason: 'immune' }
  if (e.when) {
    const { attribute, op, value } = e.when,
      v = read(attribute)
    if (!(op === 'eq' ? v === value : op === 'ne' ? v !== value : op === 'lt' ? v < value : v >= value))
      return { reason: 'condition' }
  }
  const strength = e.intensity * (1 - (e.resistance ? read(e.resistance) : 0))
  return strength > 0 ? { strength } : { reason: 'resisted' }
}
export function initial(plan, overrides) {
  fields(overrides, 'initial', [], Object.keys(plan.attributes))
  return Object.fromEntries(
    plan.recipe.attributes.map((a) => {
      const v = Object.hasOwn(overrides, a.id) ? overrides[a.id] : (a.current ?? a.base)
      check(valueOfType(a, v), 'initial.' + a.id)
      return [a.id, v]
    }),
  )
}
