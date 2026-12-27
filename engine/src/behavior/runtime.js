import { createAgentBrain, createPerceptionScheduler } from '../agent-brain.js'
import { fixedStep } from '../core.js'
import { random } from '../physics.js'
import { behaviorCommands, compileBehavior, validId, check } from './contract.js'

const point = (p) => p && [p.x, p.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e8)
const copy = (p) => ({ x: p.x, z: p.z })
const distance = (p, q) => Math.hypot(p.x - q.x, p.z - q.z)
const statuses = ['running', 'completed', 'rejected', 'cancelled']
const count = (n) => Number.isSafeInteger(n) && n >= 0
const idle = () => ({ mode: 'idle', point: null, stimulus: null })
const comparisons = {
  eq: (x, y) => x === y,
  ne: (x, y) => x !== y,
  gt: (x, y) => x > y,
  lt: (x, y) => x < y,
  gte: (x, y) => x >= y,
  lte: (x, y) => x <= y,
}
function matches(edge, facts) {
  return edge.when.every(
    ({ fact, op, value }) =>
      Object.hasOwn(facts, fact) &&
      typeof facts[fact] === typeof value &&
      comparisons[op](facts[fact], value),
  )
}
// One fixed step per call. Host inputs are borrowed only during this call.
export function createBehavior(document, { actor, visit, home, seed = 0, checkpoint, interrupt }) {
  const { recipe, byId, outgoing, signature } = compileBehavior(document)
  check(validId(actor) && validId(visit) && point(home) && count(seed) && seed <= 0xffffffff, 'binding')
  const identity = { version: 1, actor, visit, seed, recipe: signature }
  const brain = createAgentBrain(recipe.senses)
  let s = {
    tick: 0,
    state: recipe.initial,
    entered: 0,
    edge: 1,
    priority: 0,
    status: 'running',
    reason: 'initial',
    cursor: 0,
    offset: { x: 0, z: 0 },
    home: copy(home),
    cooldowns: [],
    sample: 0,
    paused: false,
  }
  let closed = false,
    busy = false,
    latest = null
  const history = []
  const time = () => s.tick * fixedStep
  const available = () => check(!closed && !busy, 'disposed or recursive')
  const log = (reason, from = s.state) => {
    if (history.length === 32) history.shift()
    history.push({ tick: s.tick, from, to: s.state, reason, status: s.status })
  }
  if (checkpoint) {
    for (const k of Object.keys(identity)) check(checkpoint[k] === identity[k], 'checkpoint ' + k)
    const r = checkpoint.data
    check(
      r &&
        Object.hasOwn(byId, r.state) &&
        validId(r.state) &&
        count(r.tick) &&
        count(r.entered) &&
        r.entered <= r.tick &&
        count(r.edge) &&
        count(r.priority) &&
        r.priority <= 255 &&
        r.edge > 0 &&
        r.edge <= r.tick + 1 &&
        count(r.sample) &&
        r.sample <= r.tick &&
        count(r.cursor) &&
        r.cursor < (byId[r.state].action.points?.length ?? 1) &&
        point(r.offset) &&
        point(r.home) &&
        r.home.x === home.x &&
        r.home.z === home.z &&
        typeof r.paused === 'boolean' &&
        statuses.includes(r.status) &&
        validId(r.reason),
      'checkpoint data',
    )
    check(Array.isArray(r.cooldowns) && r.cooldowns.length <= recipe.transitions.length, 'cooldowns')
    const seen = new Set()
    for (const [id, end] of r.cooldowns) {
      const e = recipe.transitions.find((t) => t.id === id)
      check(e && !seen.has(id) && count(end) && end > r.tick && end <= r.tick + e.cooldown, 'cooldown')
      seen.add(id)
    }
    check(
      Object.keys(r).length === Object.keys(s).length && Object.keys(s).every((k) => Object.hasOwn(r, k)),
      'checkpoint fields',
    )
    check(
      Array.isArray(checkpoint.memory?.records) &&
        checkpoint.memory.records.length <= recipe.senses.capacity &&
        checkpoint.memory.records.every(
          (rec) =>
            point(rec.position) &&
            validId(rec.sourceId) &&
            rec.observedAt >= 0 &&
            rec.expires - rec.observedAt <= recipe.senses.memory + 1e-7,
        ),
      'memory',
    )
    s = {
      ...r,
      home: copy(r.home),
      offset: copy(r.offset),
      cooldowns: r.cooldowns.map(([id, end]) => [id, end]),
    }
    brain.restore(time(), checkpoint.memory)
    if (byId[s.state].action.kind === 'request' && s.status === 'running' && s.tick > 0) {
      s.status = 'cancelled'
      s.reason = 'unloaded'
      log(s.reason)
    }
  }
  function shift(p) {
    return { x: p.x + s.offset.x, z: p.z + s.offset.z }
  }
  function goalFor(a, self, o) {
    switch (behaviorCommands[a.kind]) {
      case 'home':
        return copy(s.home)
      case 'route': {
        let goal = shift(a.points[s.cursor])
        if (distance(self, goal) <= (a.radius ?? 0.2)) {
          s.cursor = (s.cursor + 1) % a.points.length
          goal = shift(a.points[s.cursor])
        }
        return goal
      }
      case 'region': {
        const { min, max } = a.region
        const draw = () => {
          const rng = random((seed + Math.imul(s.sample, 2654435761)) >>> 0)
          return shift({ x: min.x + (max.x - min.x) * rng(), z: min.z + (max.z - min.z) * rng() })
        }
        let p = draw()
        if (distance(self, p) <= (a.radius ?? 0.2)) {
          s.sample++
          p = draw()
        }
        return p
      }
      case 'away': {
        if (!o.point) return null
        const d = distance(self, o.point)
        if (d < 1e-6) return null
        // Keep a fixed safety perimeter around the evidence, not an endless moving goal.
        return {
          x: o.point.x + ((self.x - o.point.x) * a.distance) / d,
          z: o.point.z + ((self.z - o.point.z) * a.distance) / d,
        }
      }
      case 'live':
        return o.mode === 'track' ? copy(o.point) : null
      case 'memory':
      case 'look':
      case 'action':
        return o.point ? copy(o.point) : null
      default:
        return null
    }
  }
  function settle(status, reason) {
    check(statuses.includes(status) && validId(reason), 'feedback')
    if (s.status !== status || s.reason !== reason) {
      s.status = status
      s.reason = reason
      log(reason)
    }
  }
  function step(
    {
      self,
      observation,
      target,
      clear,
      sample = false,
      events = [],
      inputs = {},
      capabilities = [],
      invalid = [],
      committed = false,
    },
    grant = sample,
  ) {
    available()
    if (s.paused) return null
    check(
      point(self) &&
        Array.isArray(events) &&
        events.length <= 32 &&
        Array.isArray(invalid) &&
        invalid.length <= 32,
      'frame',
    )
    busy = true
    try {
      s.tick++
      const t = time()
      for (const id of invalid) {
        check(validId(id), 'invalid source')
        brain.forget(id)
      }
      for (const event of events) {
        check(
          ['sound', 'alert', 'damage'].includes(event.kind) &&
            validId(event.sourceId) &&
            point(event.position),
          'event',
        )
        if (
          !invalid.includes(event.sourceId) &&
          (event.radius === undefined ||
            (Number.isFinite(event.radius) &&
              event.radius >= 0 &&
              distance(self, event.position) <= event.radius))
        )
          brain.record(t, { kind: event.kind, sourceId: event.sourceId, position: event.position })
      }
      if (grant && target && !observation && !invalid.includes(target.id)) {
        check(validId(target.id) && typeof clear === 'function', 'sight')
        brain.observe(t, self, target, { sourceId: target.id, clear: (a, b) => clear(a, b) === true })
      }
      let o = observation ?? brain.read(t)
      if (o.mode !== 'idle' && invalid.includes(o.stimulus?.sourceId)) o = idle()
      check(
        ['idle', 'track', 'investigate'].includes(o.mode) &&
          (o.mode === 'idle' ? o.point == null : point(o.point) && validId(o.stimulus?.sourceId)),
        'observation',
      )
      const elapsed = s.tick - s.entered
      const facts = {
        elapsed,
        mode: o.mode,
        kind: o.stimulus?.kind ?? 'none',
        status: s.status,
        reason: s.reason,
        grounded: self.grounded === true,
      }
      if (o.point) {
        facts.distance = distance(self, o.point)
        facts.age = Math.max(0, t - o.stimulus.observedAt)
      }
      for (const k of recipe.inputs)
        if (Object.hasOwn(inputs, k)) {
          const v = inputs[k]
          check(
            typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 64),
            'input ' + k,
          )
          facts[k] = v
        }
      if (s.cooldowns.length) s.cooldowns = s.cooldowns.filter(([, end]) => end > s.tick)
      let transition = null
      if (!committed && elapsed >= (byId[s.state].hold ?? 0)) {
        const e = outgoing[s.state].find(
          (e) => elapsed >= (e.after ?? 0) && !s.cooldowns.some(([id]) => e.id === id) && matches(e, facts),
        )
        if (e) {
          const from = s.state
          const permission =
            s.status === 'running' && latest && interrupt
              ? interrupt({ ...latest, by: e.id, priority: e.priority })
              : true
          if (permission !== true) log(permission === 'recovering' ? 'recovering' : 'interrupt-denied')
          else {
            if (s.status === 'running' && s.tick > 1) settle('cancelled', 'transition')
            Object.assign(s, {
              state: e.to,
              entered: s.tick,
              cursor: 0,
              status: 'running',
              priority: e.priority,
              reason: e.id,
              edge: s.edge + 1,
            })
            if (e.cooldown) s.cooldowns.push([e.id, s.tick + e.cooldown])
            transition = e.id
            log(e.id, from)
          }
        }
      }
      const a = byId[s.state].action,
        mode = behaviorCommands[a.kind]
      if (mode === 'forget') {
        brain.forget()
        o = idle()
      }
      const capability = a.capabilities?.find((k) => capabilities.includes(k)) ?? null
      let goal = !committed && s.status === 'running' ? goalFor(a, self, o) : null
      if (mode === 'away' && goal && distance(self, o.point) >= a.distance) goal = copy(self)
      const needsGoal = ['live', 'memory', 'away'].includes(mode)
      if (committed || (needsGoal && !goal) || (a.capabilities && !capability)) {
        const reason = committed ? 'committed' : needsGoal && !goal ? 'lost' : 'unsupported'
        if (!committed && s.status === 'running') settle('rejected', reason)
        goal = null
      }
      const enabled = !committed && s.status === 'running'
      latest = Object.freeze({
        actor,
        visit,
        tick: s.tick,
        edge: s.edge,
        priority: s.priority,
        state: s.state,
        transition,
        reason: committed ? 'committed' : s.reason,
        status: s.status,
        kind: enabled ? a.kind : 'wait',
        capability: enabled ? capability : null,
        goal: enabled && goal ? Object.freeze(goal) : null,
        speed: a.speed ?? 1.5,
        radius: a.radius ?? 0.2,
        mode: o.mode,
        evidence: o.stimulus?.kind ?? null,
        source: o.stimulus?.sourceId ?? null,
      })
      return latest
    } finally {
      busy = false
    }
  }
  return Object.freeze({
    actor,
    visit,
    step,
    get due() {
      return brain.next
    },
    get now() {
      return time()
    },
    get paused() {
      return s.paused
    },
    feedback(intent, status, reason = status) {
      available()
      if (intent !== latest || !latest || s.paused || s.status !== 'running') return false
      settle(status, reason)
      return true
    },
    inspect() {
      available()
      return {
        state: s.state,
        tick: s.tick,
        status: s.status,
        reason: s.reason,
        intent: latest,
        memory: brain.snapshot(time()),
        history: history.map((h) => ({ ...h })),
      }
    },
    pause(value = true) {
      available()
      check(typeof value === 'boolean', 'pause')
      s.paused = value
    },
    rebase(dx, dz) {
      available()
      check(point({ x: dx, z: dz }), 'rebase')
      for (const p of [s.offset, s.home]) {
        p.x += dx
        p.z += dz
      }
      brain.translate(dx, dz)
      // Invalidate feedback in the old coordinates, retaining the current
      // reservation for the next transition's interruption check.
      if (latest) {
        const p = latest.goal
        latest = Object.freeze({
          ...latest,
          goal: p ? Object.freeze({ x: p.x + dx, z: p.z + dz }) : null,
        })
      }
    },
    checkpoint() {
      available()
      return { ...identity, data: structuredClone(s), memory: brain.checkpoint(time()) }
    },
    dispose() {
      if (closed) return
      available()
      brain.forget()
      history.length = 0
      latest = null
      closed = true
    },
  })
}

// Only one scheduler pass per fixed tick, even with zero visibility candidates.
export function behaviorBatch({ budget = 64 } = {}) {
  const scheduler = createPerceptionScheduler({ budget })
  let tick = 0
  return {
    step(rows) {
      check(Array.isArray(rows) && rows.length <= 4096, 'batch')
      const ids = new Set()
      const requests = []
      for (const { behavior: b, frame: f } of rows) {
        check(!ids.has(b.actor), 'duplicate actor')
        ids.add(b.actor)
        if (!b.paused && f.target && !f.observation)
          requests.push({ id: b.actor, dueAt: tick * fixedStep + (b.due - b.now) })
      }
      const grants = scheduler.select((tick + 1) * fixedStep, requests)
      tick++
      return rows.map(({ behavior: b, frame: f }) => b.step(f, grants.has(b.actor)))
    },
    stats: () => ({ ...scheduler.stats(), tick }),
  }
}
