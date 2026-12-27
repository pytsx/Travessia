// Portable data only. No callback, dynamic property path or expression in a plan.
export const attributeLimits = Object.freeze({
  attributes: 32,
  effects: 64,
  duration: 36000,
  pulses: 64,
  entities: 50,
  active: 16,
  holds: 8,
  operations: 4096,
  history: 128,
})
export function check(ok, path) {
  if (!ok) throw new TypeError('Invalid attributes: ' + path)
}
export const id = (s) =>
  typeof s === 'string' &&
  /^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(s) &&
  !Object.hasOwn(Object.prototype, s) &&
  s !== 'prototype'
export const integer = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max
export const scalar = (v) => Number.isFinite(v) && Math.abs(v) <= 1e6
export function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    for (const v of Object.values(o)) freeze(v)
    Object.freeze(o)
  }
  return o
}
// Validate before copying. In particular do not invoke getters or toJSON.
export function data(input, budget = 4096) {
  const visit = (v, path, depth) => {
    check(--budget >= 0 && depth <= 8, path + ' budget')
    if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return Object.is(v, -0) ? 0 : v
    if (typeof v === 'string') {
      check(v.length <= 192, path + ' length')
      return v
    }
    check(v && typeof v === 'object', path)
    const array = Array.isArray(v)
    check(Object.getPrototypeOf(v) === (array ? Array.prototype : Object.prototype), path + ' prototype')
    const keys = Reflect.ownKeys(v)
    check(keys.length <= budget + 1 && (!array || keys.length === v.length + 1), path + ' keys')
    const result = array ? [] : {}
    for (const key of keys) {
      if (array && key === 'length') continue
      const d = Object.getOwnPropertyDescriptor(v, key)
      check(
        d.enumerable && Object.hasOwn(d, 'value') && (array ? key === String(result.length) : id(key)),
        path + ' key',
      )
      result[key] = visit(d.value, path + '.' + key, depth + 1)
    }
    return result
  }
  return visit(input, '$', 0)
}
export function fields(o, path, required, optional = []) {
  check(o && typeof o === 'object' && !Array.isArray(o), path)
  for (const key of required) check(Object.hasOwn(o, key), path + '.' + key)
  for (const key of Object.keys(o))
    check(required.includes(key) || optional.includes(key), path + '.' + key + ' unknown')
}
function index(items, min, max, path) {
  check(Array.isArray(items) && integer(items.length, min, max), path + ' length')
  const map = {}
  for (const [i, item] of items.entries()) {
    check(id(item?.id) && !Object.hasOwn(map, item.id), path + '[' + i + '].id')
    map[item.id] = item
  }
  return map
}
export function valueOfType(a, v) {
  if (a.type === 'flag') return typeof v === 'boolean'
  if (a.type === 'state') return a.values.includes(v)
  return scalar(v) && v >= a.min && v <= a.max && (a.round === 'none' || Number.isInteger(v))
}
function attribute(a) {
  const p = 'attributes.' + a.id
  const keys = ['id', 'type', 'base']
  if (a.type === 'flag' || a.type === 'state') {
    fields(a, p, [...keys, 'override', ...(a.type === 'state' ? ['values'] : [])])
    if (a.type === 'state')
      check(
        Array.isArray(a.values) &&
          integer(a.values.length, 1, 16) &&
          a.values.every(id) &&
          new Set(a.values).size === a.values.length,
        p + '.values',
      )
  } else {
    check(['number', 'resource'].includes(a.type), p + '.type')
    fields(a, p, [
      ...keys,
      'min',
      'max',
      'unit',
      'round',
      ...(a.type === 'resource' ? ['current', 'regulation'] : ['override']),
    ])
    check(typeof a.unit === 'string' && /^[\p{L}0-9.%/_ -]{1,24}$/u.test(a.unit), p + '.unit')
    check(['none', 'floor', 'ceil', 'nearest'].includes(a.round), p + '.round')
    check(valueOfType(a, a.min) && valueOfType(a, a.max), p + '.limits')
    if (a.type === 'resource') {
      check(a.min >= 0 && valueOfType(a, a.current), p + '.current')
      check(['manual', 'periodic'].includes(a.regulation), p + '.regulation')
    }
  }
  if (a.type !== 'resource') check(typeof a.override === 'boolean', p + '.override')
  check(valueOfType(a, a.base), p + '.base')
}
function effect(e, attrs, edges) {
  const p = 'effects.' + e.id
  fields(
    e,
    p,
    ['id', 'category', 'delay', 'duration', 'stack', 'intensity', 'modifier'],
    [
      'resistance',
      'immunity',
      'when',
      ...(e.stack === 'stack' ? ['cap'] : []),
      ...(e.modifier?.op === 'recover' ? ['interval'] : []),
    ],
  )
  check(id(e.category), p + '.category')
  check(
    integer(e.delay, 0, attributeLimits.duration) && integer(e.duration, 1, attributeLimits.duration),
    p + '.ticks',
  )
  check(
    ['unique', 'renew', 'replace', 'stack'].includes(e.stack) &&
      (e.stack !== 'stack' || integer(e.cap, 2, 8)),
    p + '.stack',
  )
  check(scalar(e.intensity) && e.intensity > 0 && e.intensity <= 1, p + '.intensity')
  const m = e.modifier
  fields(m, p + '.modifier', ['attribute', 'op', ...(m?.op === 'clamp' ? ['min', 'max'] : ['value'])])
  const a = attrs[m.attribute]
  check(id(m.attribute) && a, p + '.modifier.attribute')
  if (m.op === 'recover') {
    check(
      a.type === 'resource' && a.regulation === 'periodic' && scalar(m.value) && m.value > 0,
      p + '.recover',
    )
    check(
      integer(e.interval, 1, e.duration) &&
        Math.floor(e.duration / e.interval) <= attributeLimits.pulses,
      p + '.interval',
    )
  } else if (m.op === 'override' || m.op === 'clamp') {
    check(e.intensity === 1 && !Object.hasOwn(e, 'resistance'), p + '.binary intensity')
    if (m.op === 'override') check(a.override === true && valueOfType(a, m.value), p + '.override')
    else
      check(
        a.type === 'number' && valueOfType(a, m.min) && valueOfType(a, m.max) && m.min <= m.max,
        p + '.clamp',
      )
  } else {
    check(
      a.type === 'number' &&
        scalar(m.value) &&
        (m.op === 'add' || (m.op === 'multiply' && m.value >= 0)),
      p + '.operator',
    )
  }
  const dependency = (key, ref) => {
    check(id(ref) && Object.hasOwn(attrs, ref), p + '.' + key)
    edges[a.id].add(ref)
    return attrs[ref]
  }
  if ('when' in e) {
    fields(e.when, p + '.when', ['attribute', 'op', 'value'])
    const b = dependency('when', e.when.attribute)
    check(
      valueOfType(b, e.when.value) &&
        (['eq', 'ne'].includes(e.when.op) ||
          (['number', 'resource'].includes(b.type) && ['lt', 'gte'].includes(e.when.op))),
      p + '.when value/operator',
    )
  }
  if ('immunity' in e) check(dependency('immunity', e.immunity).type === 'flag', p + '.immunity')
  if ('resistance' in e) {
    const b = dependency('resistance', e.resistance)
    check(b.type === 'number' && b.min >= 0 && b.max <= 1, p + '.resistance')
  }
}
export function compileAttributes(input) {
  const recipe = data(input)
  fields(recipe, 'recipe', ['version', 'attributes', 'effects'])
  check(recipe.version === 1, 'version')
  const attributes = index(recipe.attributes, 1, attributeLimits.attributes, 'attributes')
  const effects = index(recipe.effects, 0, attributeLimits.effects, 'effects')
  const edges = Object.fromEntries(recipe.attributes.map((a) => [a.id, new Set()]))
  recipe.attributes.forEach(attribute)
  recipe.effects.forEach((e) => effect(e, attributes, edges))
  const pending = new Set(),
    done = new Set()
  function walk(key) {
    if (done.has(key)) return
    check(!pending.has(key), 'cycle at ' + key)
    pending.add(key)
    edges[key].forEach(walk)
    pending.delete(key)
    done.add(key)
  }
  Object.keys(attributes).forEach(walk)
  return freeze({ recipe, attributes, effects })
}
