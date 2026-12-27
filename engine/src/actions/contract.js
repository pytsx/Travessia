// JSON is data only. The registry and the compiled-plan brand never cross a save boundary.
import { fixedStep } from '../core.js'
const owners = new WeakMap()
export function check(ok, reason) {
  if (!ok) throw new RangeError('action: ' + reason)
}
export function fields(obj, names, path) {
  check(
    obj &&
      Object.getPrototypeOf(obj) === Object.prototype &&
      Object.keys(obj).every((k) => names.includes(k)),
    path + ' fields',
  )
}
export function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    for (const v of Object.values(o)) freeze(v)
    Object.freeze(o)
  }
  return o
}
export const validId = (id) =>
  typeof id === 'string' && /^[a-z][a-z0-9-]{0,46}$/.test(id) && id !== 'constructor'
const range = (x, min, max) => Number.isFinite(x) && x >= min && x <= max
export const int = (x, min, max) => Number.isInteger(x) && range(x, min, max)
const list = (v, min, max) => Array.isArray(v) && int(v.length, min, max)
function copy(data) {
  let nodes = 0
  function visit(v, depth) {
    check(++nodes <= 4096 && depth <= 10, 'JSON budget')
    if (v === null || typeof v !== 'object') {
      check(
        typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 96),
        'JSON value',
      )
      return v
    }
    const a = Array.isArray(v)
    check(a || Object.getPrototypeOf(v) === Object.prototype, 'JSON object')
    const keys = Reflect.ownKeys(v)
    if (a) check(keys.pop() === 'length' && keys.length === v.length, 'JSON array')
    const result = a ? [] : {}
    for (const k of keys) {
      const d = Object.getOwnPropertyDescriptor(v, k)
      check(
        d.enumerable &&
          'value' in d &&
          typeof k === 'string' &&
          k.length <= 48 &&
          (a ? k === String(result.length) : !['constructor', 'prototype', '__proto__'].includes(k)),
        'JSON key',
      )
      result[k] = visit(d.value, depth + 1)
    }
    return result
  }
  return visit(data, 0)
}
const vector = (v) => list(v, 3, 3) && v.every((n) => range(n, -100000, 100000))
const types = {
  actor: validId,
  target: validId,
  socket: validId,
  hand: (v) => ['l', 'r', 'both'].includes(v),
  position: vector,
  direction: (v) => vector(v) && Math.abs(Math.hypot(...v) - 1) < 1e-5,
  intensity: (v) => range(v, 0, 1),
  charge: (v) => range(v, 0, 1),
  duration: (v) => int(v, 1, 3600),
  level: (v) => int(v, 0, 100),
  flag: (v) => typeof v === 'boolean',
}
export function values(raw, shape, label) {
  const v = copy(raw)
  fields(v, Object.keys(shape), label)
  for (const [k, type] of Object.entries(shape))
    check(Object.hasOwn(v, k) && types[type](v[k]), label + '.' + k)
  return freeze(v)
}
export function actionInputs(plan, raw) {
  check(owners.has(plan), 'uncompiled')
  return values(raw, plan.recipe.inputs, 'input')
}
export function actionRegistry(entries) {
  check(list(entries, 1, 256), 'registry size')
  const map = new Map()
  for (const { id, version, kind, params = {}, validate = () => {}, lanes = () => [] } of entries) {
    check(
      validId(id) &&
        int(version, 1, 999) &&
        ['hand', 'body', 'face', 'vfx', 'audio', 'camera', 'presentation', 'port', 'movement'].includes(
          kind,
        ),
      'capability',
    )
    check(
      !map.has(id) &&
        Object.entries(params).every(([k, t]) => validId(k) && Object.hasOwn(types, t)) &&
        typeof validate === 'function' &&
        typeof lanes === 'function',
      'registration ' + id,
    )
    map.set(id, Object.freeze({ id, version, kind, params: freeze({ ...params }), validate, lanes }))
  }
  return Object.freeze({
    resolve(id, version) {
      const entry = map.get(id)
      check(entry && entry.version === version, 'unknown capability ' + id + '@' + version)
      return entry
    },
  })
}
export function condition(test, facts) {
  return !test || facts[test.fact] === test.equals
}
function predicate(test, facts) {
  if (test === undefined) return
  fields(test, ['fact', 'equals'], 'when')
  check(
    validId(test.fact) && Object.hasOwn(facts, test.fact) && types[facts[test.fact]](test.equals),
    'when fact',
  )
}
function overlaps(a, b) {
  return a.start < b.end && b.start < a.end
}
function checkLanes(tracks) {
  for (const [i, a] of tracks.entries())
    for (const b of tracks.slice(0, i)) {
      if (!overlaps(a, b) || !a.lanes.some((l) => b.lanes.includes(l))) continue
      // The native layers can arbitrate priorities within one compositor only.
      check(
        a.kind === b.kind && ['body', 'hand', 'face'].includes(a.kind) && a.priority !== b.priority,
        'occupation ' + a.id + ' / ' + b.id,
      )
    }
}
function materialize(t, entry, inputs) {
  const params = {}
  fields(t.params, Object.keys(entry.params), t.id)
  for (const [k, type] of Object.entries(entry.params)) {
    const raw = t.params[k]
    const v = typeof raw === 'string' && raw.startsWith('$') ? inputs[raw.slice(1)] : raw
    check(types[type](v), t.id + '.' + k)
    params[k] = v
  }
  const track = { ...t, kind: entry.kind, params }
  entry.validate(track)
  const lanes = entry.lanes(track)
  check(list(lanes, 0, 48) && lanes.every(validId), 'lanes')
  return { ...track, lanes: [...lanes] }
}
export function bindTracks(plan, registry, inputs, facts) {
  check(owners.get(plan) === registry, 'registry mismatch')
  const tracks = plan.tracks
    .filter((t) => condition(t.when, facts))
    .map((t) => materialize(t, registry.resolve(t.use, t.version), inputs))
  checkLanes(tracks)
  return freeze(tracks)
}
export function compileAction(raw, registry) {
  const recipe = freeze(copy(raw))
  fields(
    recipe,
    ['version', 'id', 'revision', 'seed', 'inputs', 'facts', 'policy', 'phases', 'tracks', 'markers'],
    'recipe',
  )
  const { id, version, revision, seed, inputs, facts, policy, phases, tracks, markers } = recipe
  check(
    validId(id) && version === 1 && int(revision, 1, 999999) && int(seed, 0, 4294967295),
    'id/version/revision/seed',
  )
  fields(inputs, Object.keys(types), 'inputs')
  check(inputs.actor === 'actor' && Object.entries(inputs).every(([k, t]) => t === k), 'input types')
  check(
    facts &&
      Object.getPrototypeOf(facts) === Object.prototype &&
      Object.keys(facts).length <= 16 &&
      Object.entries(facts).every(([k, t]) => validId(k) && ['flag', 'level', 'charge'].includes(t)),
    'facts',
  )
  fields(policy, ['concurrency', 'release', 'suspend'], 'policy')
  check(
    ['deny', 'replace'].includes(policy.concurrency) &&
      int(policy.release, 0, 120) &&
      ['pause', 'cancel'].includes(policy.suspend),
    'policy',
  )
  check(list(phases, 1, 24) && list(tracks, 1, 48) && list(markers, 0, 32), 'capacity')
  const names = new Set(),
    windows = new Map(),
    nodes = new Map()
  function unique(k) {
    check(validId(k) && !names.has(k), 'missing/duplicate id')
    names.add(k)
  }
  let duration = 0
  for (const p of phases) {
    fields(p, ['id', 'ticks'], 'phase')
    unique(p.id)
    check(int(p.ticks, 1, 3600 - duration), 'phase duration')
    windows.set(p.id, { ...p, start: duration, end: duration + p.ticks })
    duration += p.ticks
  }
  for (const t of tracks) {
    fields(
      t,
      [
        'id',
        'phase',
        'offset',
        'after',
        'ticks',
        'use',
        'version',
        'params',
        'mask',
        'priority',
        'curve',
        'fade',
        'when',
      ],
      'track',
    )
    unique(t.id)
    nodes.set(t.id, t)
  }
  const visiting = new Set(),
    resolved = new Map()
  function resolve(t) {
    if (resolved.has(t.id)) return resolved.get(t.id)
    check(!visiting.has(t.id), 'cyclic dependency ' + t.id)
    visiting.add(t.id)
    const phase = windows.get(t.phase)
    check(
      phase &&
        int(t.ticks, 1, duration) &&
        int(t.offset, 0, phase.ticks - 1) &&
        int(t.priority, 0, 99) &&
        ['linear', 'smooth'].includes(t.curve) &&
        int(t.fade, 0, t.ticks / 2),
      'timing ' + t.id,
    )
    let start = phase.start + t.offset
    if ('after' in t) {
      check(nodes.has(t.after), 'dependency ' + t.id)
      start = resolve(nodes.get(t.after)).end + t.offset
    }
    check(start >= phase.start && start < phase.end && start + t.ticks <= duration, 'window ' + t.id)
    check(
      list(t.mask, 0, 32) && t.mask.every(validId) && new Set(t.mask).size === t.mask.length,
      'mask ' + t.id,
    )
    predicate(t.when, facts)
    const cap = registry.resolve(t.use, t.version)
    check(cap.kind !== 'port', 'port as visual')
    const row = { ...t, start, end: start + t.ticks }
    fields(t.params, Object.keys(cap.params), t.id)
    for (const [k, v] of Object.entries(t.params))
      if (typeof v === 'string' && v.startsWith('$'))
        check(Object.hasOwn(inputs, v.slice(1)) && inputs[v.slice(1)] === cap.params[k], t.id + ' input')
    const samples = {
      actor: 'actor',
      target: 'target',
      hand: 'r',
      socket: 'tip',
      direction: [0, 0, 1],
      position: [0, 0, 0],
      charge: 1,
      level: 1,
      flag: true,
      intensity: 1,
      duration,
    }
    const sample = materialize(row, cap, samples)
    const tr = { ...row, kind: cap.kind, lanes: sample.lanes }
    visiting.delete(t.id)
    resolved.set(t.id, tr)
    return tr
  }
  const rows = tracks.map(resolve).sort((a, b) => a.start - b.start)
  checkLanes(rows.filter((t) => !t.when && !Object.values(t.params).includes('$hand')))
  const ports = markers
    .map((m) => {
      fields(m, ['id', 'phase', 'offset', 'use', 'version', 'when'], 'marker')
      unique(m.id)
      const p = windows.get(m.phase)
      check(
        p && int(m.offset, 0, p.ticks - 1) && registry.resolve(m.use, m.version).kind === 'port',
        'marker ' + m.id,
      )
      predicate(m.when, facts)
      return { ...m, tick: p.start + m.offset, at: (p.start + m.offset) * fixedStep }
    })
    .sort((a, b) => a.tick - b.tick)
  const plan = freeze({ recipe, phases: [...windows.values()], duration, tracks: rows, markers: ports })
  owners.set(plan, registry)
  return plan
}
