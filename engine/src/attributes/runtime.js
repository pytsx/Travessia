import { createWorld, fixedStep } from '../core.js'
import {
  attributeLimits as limits,
  check,
  compileAttributes,
  data,
  freeze,
  id,
  integer,
} from './contract.js'
import {
  admission,
  compare,
  initial,
  maxTick,
  order,
  regulate,
  request,
  reserved,
  values,
} from './state.js'
import { decode, fingerprint } from './checkpoint.js'

const identity = ({ origin, source, target, operation }) => ({ origin, source, target, operation })

// Host owns this handle. Give consumers only the narrow port below.
export function attributeSession(recipe, { session, authorize, checkpoint }) {
  const plan = compileAttributes(recipe)
  check(id(session) && typeof authorize === 'function', 'authority')
  const saved = checkpoint === undefined ? null : decode(plan, session, checkpoint)
  const rows = new Map(saved?.entities.map((row) => [row.id, row])),
    retired = new Set(saved?.retired),
    seen = new Set(saved?.seen),
    history = []
  let tick = saved?.tick ?? 0,
    paused = saved?.paused ?? false,
    closed = false,
    busy = false,
    clock,
    last
  function atomic(fn) {
    check(!busy, 'reentry')
    busy = true
    try {
      return fn()
    } finally {
      busy = false
    }
  }
  function event(r, status, reason, attribute, extra = {}) {
    const out = freeze({
      session,
      tick,
      ...identity(r),
      status,
      reason,
      attributes: attribute ? [attribute] : [],
      ...extra,
    })
    if (status !== 'denied') {
      if (history.length === limits.history) history.shift()
      history.push(out)
    }
    return out
  }
  function allowed(r, phase) {
    try {
      return authorize(freeze({ ...r }), Object.freeze({ tick, phase })) === true
    } catch {
      return false
    }
  }
  function inspect(target) {
    const row = rows.get(target)
    if (!row) return null
    return freeze({
      tick,
      id: target,
      attributes: Object.fromEntries(
        Object.keys(plan.attributes).map((k) => [k, values(plan, row, k, tick)]),
      ),
      active: row.active.map((x) => ({ ...x, end: x.start + plan.effects[x.effect].duration })),
      holds: row.holds.map((h) => ({ ...h })),
    })
  }
  function dispatch(input) {
    let r
    try {
      r = freeze(data(input, 24))
      request(plan, r)
    } catch {
      return event({}, 'denied', 'invalid')
    }
    const deny = (reason) => event(r, 'denied', reason)
    if (closed || paused) return deny(closed ? 'closed' : 'paused')
    if (r.session !== session) return deny('session')
    if (seen.has(r.operation)) return deny('duplicate')
    if (seen.size >= limits.operations) return deny('quota')
    const row = rows.get(r.target)
    if (!row || !rows.has(r.source)) return deny('unavailable')
    const { active, holds, current } = row
    let key = r.attribute,
      reason = r.kind,
      status = 'accepted',
      extra = {},
      commit
    if (r.kind === 'apply') {
      const e = plan.effects[r.effect],
        matches = active.filter((x) => x.effect === e.id)
      key = e.modifier.attribute
      const { strength, reason: blocked } = admission(plan, row, e, tick)
      if (blocked) return deny(blocked)
      if (matches.length && e.stack === 'unique') return deny('unique')
      if (e.stack === 'stack' && matches.length >= e.cap) return deny('cap')
      const old = e.stack === 'stack' ? null : matches[0]
      if (!old && active.length >= limits.active) return deny('quota')
      const renew = old && e.stack === 'renew'
      const instance = renew ? old.instance : r.operation
      const x = { ...identity(r), instance, effect: e.id, strength, start: tick + e.delay }
      reason = old ? e.stack : 'apply'
      extra = {
        effect: e.id,
        category: e.category,
        instance,
        start: x.start,
        end: x.start + e.duration,
        strength,
      }
      commit = () => {
        if (old) {
          active.splice(active.indexOf(old), 1)
          if (!renew) event(old, 'cancelled', 'replaced', key, { instance: old.instance })
        }
        active.push(x)
        active.sort(order)
      }
    } else if (r.kind === 'cancel') {
      const i = active.findIndex((x) => x.instance === r.instance)
      if (i < 0) return deny('missing')
      key = plan.effects[active[i].effect].modifier.attribute
      extra = { instance: r.instance }
      status = 'cancelled'
      commit = () => active.splice(i, 1)
    } else if (r.kind === 'settle' || r.kind === 'release') {
      const i = holds.findIndex((h) => h.operation === r.reservation && h.source === r.source)
      if (i < 0) return deny('missing')
      const h = holds[i]
      key = h.attribute
      if (r.kind === 'release') status = 'cancelled'
      extra = { reservation: h.operation, amount: h.amount }
      commit = () => {
        holds.splice(i, 1)
        if (r.kind === 'settle') current[key] = regulate(plan.attributes[key], current[key] - h.amount)
      }
    } else {
      const a = plan.attributes[key]
      if (
        (r.kind === 'reserve' || r.kind === 'consume') &&
        r.amount > current[key] - a.min - reserved(row, key)
      )
        return deny('insufficient')
      if (r.kind === 'reserve') {
        if (holds.length >= limits.holds) return deny('quota')
        const h = { ...identity(r), attribute: key, amount: r.amount, end: tick + r.duration }
        extra = { reservation: h.operation, amount: h.amount, end: h.end }
        commit = () => holds.push(h)
      } else {
        const next =
          r.kind === 'set'
            ? r.value
            : regulate(a, current[key] + (r.kind === 'recover' ? r.amount : -r.amount))
        commit = () => {
          current[key] = next
        }
      }
    }
    if (!allowed(r, 'request')) return deny('authority')
    const before = values(plan, row, key, tick)
    commit()
    seen.add(r.operation)
    return event(r, status, reason, key, { ...extra, before, after: values(plan, row, key, tick) })
  }
  function advance(row) {
    for (let i = row.holds.length - 1; i >= 0; i--) {
      const h = row.holds[i]
      if (h.end <= tick) {
        row.holds.splice(i, 1)
        event(h, 'cancelled', 'timeout', h.attribute)
      }
    }
    // A delayed modifier cannot affect a condition or a pulse before host approval.
    if (row.active.some((x) => x.start === tick)) {
      const starting = row.active.filter((x) => x.start === tick)
      row.active = row.active.filter((x) => x.start !== tick)
      for (const x of starting) {
        const e = plan.effects[x.effect]
        const reason = admission(plan, row, e, tick).reason
        if (reason || !allowed({ session, kind: 'apply', ...x }, 'start'))
          event(x, 'cancelled', reason ?? 'authority', e.modifier.attribute, { instance: x.instance })
        else row.active.push(x)
      }
      row.active.sort(order)
    }
    // Sorted by effect and stable instance. No timers, catch-up loop or synthetic damage.
    for (let i = 0; i < row.active.length;) {
      const x = row.active[i],
        e = plan.effects[x.effect],
        m = e.modifier,
        k = m.attribute
      const age = tick - x.start,
        pulse = e.interval && age > 0 && age % e.interval === 0
      let why
      if (pulse) {
        why = admission(plan, row, e, tick).reason
        if (!why && !allowed({ session, kind: 'apply', ...x }, 'pulse')) why = 'authority'
        if (!why) {
          const before = row.current[k]
          const after = (row.current[k] = regulate(plan.attributes[k], before + m.value * x.strength))
          event(x, 'accepted', 'pulse', k, { instance: x.instance, before, after })
        }
      }
      if (why || age >= e.duration) {
        row.active.splice(i, 1)
        event(x, 'cancelled', why ?? 'expired', k, { instance: x.instance })
      } else i++
    }
  }
  function step(dt, world) {
    return atomic(() => {
      if (closed) return
      check(
        dt === fixedStep && integer(world?.ticks, 1, maxTick) && (!clock || clock === world),
        'world step',
      )
      if (last === world.ticks) return
      check(!clock || world.ticks === last + 1, 'skipped tick')
      clock = world
      last = world.ticks
      if (paused) return
      check(tick < maxTick, 'tick limit')
      tick++
      for (const key of [...rows.keys()].sort(compare)) advance(rows.get(key))
    })
  }
  function drop(key) {
    if (!rows.has(key)) return false
    check(retired.size < limits.operations, 'retired quota')
    for (const row of rows.values()) {
      const keep = (x) => {
        if (x.source !== key && x.target !== key) return true
        event(x, 'cancelled', 'discarded', x.attribute ?? plan.effects[x.effect].modifier.attribute, {
          instance: x.instance ?? x.operation,
        })
        return false
      }
      row.active = row.active.filter(keep)
      row.holds = row.holds.filter(keep)
    }
    retired.add(key)
    rows.delete(key)
    return true
  }
  function dispose() {
    check(!busy, 'reentry')
    closed = true
    clock = null
    rows.clear()
    retired.clear()
    seen.clear()
    history.length = 0
  }
  return Object.freeze({
    get tick() {
      return tick
    },
    get paused() {
      return paused
    },
    register(key, overrides = {}) {
      return atomic(() => {
        check(
          !closed &&
            id(key) &&
            !rows.has(key) &&
            !retired.has(key) &&
            rows.size < limits.entities &&
            retired.size + rows.size < limits.operations,
          'registration',
        )
        rows.set(key, { id: key, current: initial(plan, data(overrides, 64)), active: [], holds: [] })
      })
    },
    request: (input) => atomic(() => dispatch(input)),
    step,
    inspect,
    events: () => history.slice(),
    pause(value = true) {
      check(!busy && !closed && typeof value === 'boolean', 'pause')
      paused = value
    },
    discard: (key) => atomic(() => drop(key)),
    dispose,
    stats: () =>
      Object.freeze({
        entities: rows.size,
        retired: retired.size,
        operations: seen.size,
        active: [...rows.values()].reduce((n, r) => n + r.active.length, 0),
        holds: [...rows.values()].reduce((n, r) => n + r.holds.length, 0),
        history: history.length,
        closed,
      }),
    checkpoint() {
      check(!busy && !closed, 'checkpoint')
      return freeze(
        data(
          {
            version: 1,
            recipeId: fingerprint(plan),
            session,
            tick,
            paused,
            seen: [...seen],
            retired: [...retired],
            entities: [...rows.values()],
          },
          24000,
        ),
      )
    },
  })
}

// Only a trusted host may bind this translation. The consumer never receives the session.
export function attributePort(service, resolve) {
  check(typeof resolve === 'function' && typeof service?.request === 'function', 'port')
  let busy = false
  return Object.freeze({
    request(intent) {
      if (busy) return false
      busy = true
      try {
        const r = resolve(intent)
        return !!r && service.request(r).status !== 'denied'
      } catch {
        return false
      } finally {
        busy = false
      }
    },
  })
}

// Scrub in a new private world. No live callbacks, checkpoints or scene handles.
export function previewAttributes(recipe, options) {
  const config = data(options, 5000)
  fieldsPreview(config)
  const { entities, requests, ticks } = config
  const service = attributeSession(recipe, { session: 'preview', authorize: () => true }),
    world = createWorld([service])
  try {
    for (const e of entities) service.register(e.id, e.values)
    const results = requests.map((r) => service.request({ ...r, session: 'preview' }))
    for (let i = 0; i < ticks; i++) world.step(fixedStep)
    return freeze({
      results,
      entities: entities.map((e) => service.inspect(e.id)),
      events: service.events(),
    })
  } finally {
    world.dispose()
  }
}
function fieldsPreview(c) {
  check(
    c &&
      Object.keys(c).length === 3 &&
      Array.isArray(c.entities) &&
      c.entities.length <= limits.entities &&
      Array.isArray(c.requests) &&
      c.requests.length <= limits.history &&
      integer(c.ticks, 0, limits.duration),
    'preview',
  )
}
