// The same bounded vocabulary drives validation and inspector controls.
const number = (minimum, maximum, unit, type = 'number') => ({ type, minimum, maximum, unit })
const ticks = number(0, 36000, 'tick', 'integer'),
  metres = number(0, 1024, 'm')
const id = { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$' }
const choice = (...values) => ({ type: 'string', enum: values })
const list = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems })
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const point = object({ x: number(-1e6, 1e6, 'm'), z: number(-1e6, 1e6, 'm') })
const commands = {
  rest: 'pose',
  wait: 'hold',
  observe: 'look',
  alert: 'look',
  abandon: 'forget',
  request: 'action',
  patrol: 'route',
  explore: 'region',
  investigate: 'memory',
  search: 'memory',
  approach: 'memory',
  follow: 'live',
  escort: 'live',
  chase: 'live',
  avoid: 'away',
  flee: 'away',
  retreat: 'away',
  return: 'home',
}
const action = object(
  {
    kind: choice(...Object.keys(commands)),
    capabilities: list(id, 1, 8),
    speed: number(0.01, 30, 'm/s'),
    radius: metres,
    distance: number(0.1, 1024, 'm'),
    points: list(point, 1, 64),
    region: object({ min: point, max: point }),
  },
  ['kind'],
)
const state = object({ id, action, hold: ticks }, ['id', 'action'])
const condition = object({
  fact: id,
  op: choice('eq', 'ne', 'gt', 'lt', 'gte', 'lte'),
  value: { type: ['boolean', 'string', 'number'], maxLength: 64, minimum: -1e9, maximum: 1e9 },
})
const edge = object(
  {
    id,
    from: choice('*'),
    to: id,
    priority: number(0, 255, 'rank', 'integer'),
    after: ticks,
    cooldown: ticks,
    when: list(condition, 0, 12),
  },
  ['id', 'from', 'to', 'priority', 'when'],
)
edge.properties.from = { type: 'string', pattern: '^(?:[*]|[A-Za-z][A-Za-z0-9_.:-]{0,63})$' }
const senses = object({
  range: number(0.1, 1024, 'm'),
  halfAngle: number(0, Math.PI, 'rad'),
  memory: number(0.01, 600, 's'),
  capacity: number(1, 32, 'facts', 'integer'),
})
function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.values(o).forEach(freeze)
    Object.freeze(o)
  }
  return o
}
export const behaviorCommands = freeze(commands)
export const behaviorSchema = freeze(
  object({
    version: { type: 'integer', const: 1 },
    id,
    initial: id,
    senses,
    inputs: list(id, 0, 32),
    states: list(state, 1, 64),
    transitions: list(edge, 0, 256),
  }),
)
export const observationFields = freeze({
  mode: 'string',
  kind: 'string',
  distance: 'number',
  age: 'number',
  status: 'string',
  reason: 'string',
  grounded: 'boolean',
  elapsed: 'number',
})
const identifier = new RegExp(id.pattern)
export const validId = (v) => typeof v === 'string' && identifier.test(v)
export function check(ok, path) {
  if (!ok) throw new RangeError('behavior ' + path)
}
function validate(schema, v, path) {
  const type = Array.isArray(v) ? 'array' : typeof v
  check(schema.type === 'integer' ? Number.isSafeInteger(v) : [schema.type].flat().includes(type), path)
  if (type === 'object') {
    check(v && Object.getPrototypeOf(v) === Object.prototype, path)
    for (const key of schema.required) check(Object.hasOwn(v, key), path + '.' + key)
    for (const key of Reflect.ownKeys(v)) {
      check(
        typeof key === 'string' &&
          Object.hasOwn(schema.properties, key) &&
          Object.getOwnPropertyDescriptor(v, key).enumerable &&
          'value' in Object.getOwnPropertyDescriptor(v, key),
        path + '.' + String(key),
      )
      validate(schema.properties[key], v[key], path + '.' + key)
    }
  } else if (type === 'array') {
    check(
      v.length >= schema.minItems &&
        v.length <= schema.maxItems &&
        Reflect.ownKeys(v).length === v.length + 1,
      path + '.length',
    )
    for (let i = 0; i < v.length; i++) {
      check(
        Object.getOwnPropertyDescriptor(v, i)?.enumerable && 'value' in Object.getOwnPropertyDescriptor(v, i),
        path + '[' + i + ']',
      )
      validate(schema.items, v[i], path + '[' + i + ']')
    }
  } else if (type === 'number') {
    check(
      schema.const !== undefined
        ? v === schema.const
        : Number.isFinite(v) && v >= schema.minimum && v <= schema.maximum,
      path,
    )
  } else if (type === 'string') {
    check(
      v.length <= 64 &&
        (!schema.pattern || new RegExp(schema.pattern).test(v)) &&
        (!schema.enum || schema.enum.includes(v)),
      path,
    )
  }
}
function unique(ids, path) {
  check(new Set(ids).size === ids.length, path + ' duplicate')
}
const compiled = new WeakSet()
export function compileBehavior(document) {
  if (compiled.has(document)) return document
  validate(behaviorSchema, document, 'recipe')
  const recipe = JSON.parse(JSON.stringify(document))
  const { states, initial, transitions, inputs } = recipe
  unique(inputs, 'inputs')
  unique(
    states.map((s) => s.id),
    'states',
  )
  unique(
    transitions.map((e) => e.id),
    'transitions',
  )
  const ids = new Set(states.map((s) => s.id))
  check(ids.has(initial), 'initial')
  for (const input of inputs) check(!Object.hasOwn(observationFields, input), 'reserved ' + input)
  for (const { id, action: a } of states) {
    const mode = commands[a.kind],
      moving = ['route', 'region', 'away', 'home', 'live', 'memory'].includes(mode)
    if (a.capabilities) unique(a.capabilities, id)
    if (a.kind === 'request') check(a.capabilities, id + ' capabilities')
    check(
      (mode === 'route') === !!a.points &&
        (mode === 'region') === !!a.region &&
        (mode === 'away') === (a.distance !== undefined),
      id + ' parameters',
    )
    check(moving || (a.speed === undefined && a.radius === undefined), id + ' movement')
    if (a.region)
      for (const axis of ['x', 'z']) check(a.region.min[axis] < a.region.max[axis], id + ' region')
  }
  for (const e of transitions) {
    check(ids.has(e.to) && (e.from === '*' || ids.has(e.from)) && e.from !== e.to, e.id + ' reference')
    for (const { fact, op, value } of e.when) {
      const builtin = Object.hasOwn(observationFields, fact)
      check(
        builtin ? observationFields[fact] === typeof value : inputs.includes(fact),
        e.id + ' fact ' + fact,
      )
      check(['eq', 'ne'].includes(op) || typeof value === 'number', e.id + ' comparison')
    }
  }
  transitions.sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1))
  const outgoing = Object.fromEntries(
    states.map((s) => [
      s.id,
      transitions.filter((e) => e.to !== s.id && (e.from === s.id || e.from === '*')),
    ]),
  )
  const seen = new Set([initial])
  for (const current of seen) for (const e of outgoing[current]) seen.add(e.to)
  check(seen.size === ids.size, 'unreachable state')
  const done = new Set(),
    stack = new Set(),
    byId = Object.fromEntries(states.map((s) => [s.id, s]))
  function visit(key) {
    if (done.has(key)) return
    check(!stack.has(key), 'unguarded cycle at ' + key)
    stack.add(key)
    if (!byId[key].hold) for (const e of outgoing[key]) if (!e.after && !e.when.length) visit(e.to)
    stack.delete(key)
    done.add(key)
  }
  ids.forEach(visit)
  const plan = freeze({ recipe, byId, outgoing, signature: JSON.stringify(recipe) })
  compiled.add(plan)
  return plan
}
