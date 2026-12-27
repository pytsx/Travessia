import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, fixedStep } from '@travessia/engine'
import {
  attributeSession,
  attributePort,
  attributeCheckpoint,
  previewAttributes,
} from '@travessia/engine/attributes'
const number = { type: 'number', unit: 'u', base: 4, min: 0, max: 20, round: 'none', override: true }
const make = (id, op, value, extra = {}) => ({
  id,
  category: 'test',
  intensity: 1,
  stack: 'unique',
  delay: 0,
  duration: 6,
  modifier: { attribute: 'n', op, ...(op === 'clamp' ? { min: 1, max: 9 } : { value }) },
  ...extra,
})
const recipe = {
  version: 1,
  attributes: [
    { id: 'n', ...number },
    { id: 'immune', type: 'flag', base: false, override: true },
    { id: 'state', type: 'state', base: 'ready', values: ['ready', 'idle'], override: true },
    { id: 'ratio', ...number, max: 1, base: 0.25 },
    {
      id: 'fuel',
      type: 'resource',
      unit: 'u',
      min: 0,
      max: 10,
      base: 10,
      current: 7,
      round: 'nearest',
      regulation: 'periodic',
    },
  ],
  effects: [
    make('z', 'add', 3),
    make('a', 'multiply', 2),
    make('limit', 'clamp'),
    make('override', 'override', 15, { stack: 'replace' }),
    make('layers', 'add', 4, { resistance: 'ratio', stack: 'stack', cap: 2 }),
    make('temp', 'multiply', 0.5, {
      delay: 2,
      stack: 'renew',
      when: { attribute: 'state', op: 'eq', value: 'ready' },
    }),
    {
      ...make('restore', 'recover', 1),
      interval: 2,
      immunity: 'immune',
      modifier: { op: 'recover', attribute: 'fuel', value: 1 },
    },
  ],
}
const input = (operation, kind = 'apply', p = {}) => ({
  origin: 'host',
  source: 'a',
  target: 'b',
  session: 's',
  operation,
  kind,
  ...p,
})
const apply = (op, effect) => input(op, 'apply', { effect })
const fuel = (op, kind, amount) =>
  input(op, kind, { amount, attribute: 'fuel', ...(kind === 'reserve' ? { duration: 5 } : {}) })
function setup(authorize = () => true, checkpoint) {
  const s = attributeSession(recipe, { session: 's', authorize, checkpoint })
  if (!checkpoint) {
    s.register('a')
    s.register('b')
  }
  const w = createWorld([s])
  return {
    s,
    w,
    step(n = 1) {
      for (let i = 0; i < n; i++) w.step(fixedStep)
    },
    v: (key = 'n') => s.inspect('b').attributes[key].effective,
  }
}
test('stable composition, caps, resistance, override replacement and exact restoration', () => {
  for (const order of [
    ['z', 'a'],
    ['a', 'z'],
  ]) {
    const { s, v, step } = setup()
    for (const e of order) s.request(apply(e, e))
    assert.equal(v(), 14)
    assert.equal(s.request(apply('again', 'z')).reason, 'unique')
    s.request(apply('c', 'limit'))
    assert.equal(v(), 9)
    s.request(apply('d', 'override'))
    assert.equal(v(), 15)
    assert.equal(s.request(apply('d2', 'override')).reason, 'replace')
    assert.equal(s.request(input('stop', 'cancel', { instance: 'd' })).reason, 'missing')
    assert.equal(s.request(input('stop2', 'cancel', { instance: 'd2' })).status, 'cancelled')
    assert.equal(v(), 9)
    step(6)
    assert.equal(v(), 4)
    s.request(apply('x1', 'layers'))
    s.request(apply('x2', 'layers'))
    assert.equal(v(), 10)
    assert.equal(s.request(apply('x3', 'layers')).reason, 'cap')
    s.request(input('max', 'set', { attribute: 'ratio', value: 1 }))
    assert.equal(s.request(apply('x4', 'layers')).reason, 'resisted')
  }
})
test('renewal keeps identity, deferred start rechecks typed condition', () => {
  const { s, step, v } = setup()
  s.request(apply('first', 'temp'))
  step()
  assert.equal(v(), 4)
  step()
  assert.equal(v(), 2)
  const r = s.request(apply('fresh', 'temp'))
  assert.equal(r.instance, 'first')
  step(7)
  assert.equal(v(), 2)
  step()
  assert.equal(v(), 4)
  s.request(apply('later', 'temp'))
  s.request(input('set', 'set', { attribute: 'state', value: 'idle' }))
  step(2)
  assert.equal(v(), 4)
  assert.equal(s.stats().active, 0)
  assert.equal(s.request(apply('fail', 'temp')).reason, 'condition')
})
test('fail closed and replay safe without mutations on denial', () => {
  const { s } = setup((r) => {
    if (r.operation === 'recursive') s.discard('b')
    return r.origin === 'host'
  })
  const hold = fuel('hold', 'reserve', 6)
  assert.equal(s.request(hold).after.available, 1)
  const before = s.checkpoint(),
    events = s.events()
  for (const r of [
    hold,
    fuel('other', 'consume', 2),
    fuel('neg', 'reserve', -1),
    fuel('float', 'consume', 0.5),
    { ...apply('bad', 'z'), origin: 'unknown' },
    apply('recursive', 'z'),
    { ...apply('bad', 'z'), session: 'other' },
    { ...apply('bad', 'z'), amount: 3 },
    null,
    { ...apply('bad', 'z'), target: 'lost' },
    input('x', 'set', { attribute: 'fuel', value: 0 }),
  ]) {
    assert.equal(s.request(r).status, 'denied')
    assert.deepEqual(s.checkpoint(), before)
    assert.deepEqual(s.events(), events)
  }
  assert.equal(s.request(input('debit', 'settle', { reservation: 'hold' })).after.current, 1)
  assert.equal(s.request(input('again', 'settle', { reservation: 'hold' })).reason, 'missing')
  assert.equal(s.request(fuel('fill', 'recover', 55)).after.current, 10)
})
test('host port, revoke, pause, reservation timeout and lifecycle of both participants', () => {
  const { s, w, step, v } = setup((_, ctx) => ctx.phase !== 'pulse')
  const port = attributePort(s, (m) => m.port === 'known' && apply(m.token, 'restore'))
  assert.equal(port.request({ port: 'bad' }), false)
  const marker = { port: 'known', token: 's:a:1:m' }
  assert.equal(port.request(marker), true)
  assert.equal(port.request(marker), false)
  s.request(fuel('res', 'reserve', 2))
  s.pause()
  step(4)
  assert.equal(s.tick, 0)
  assert.equal(s.request(apply('a', 'z')).reason, 'paused')
  s.pause(false)
  step(5)
  assert.equal(s.stats().holds, 0)
  assert.equal(s.stats().active, 0)
  assert.equal(v('fuel'), 7)
  s.request(apply('new', 'temp'))
  s.request(fuel('res2', 'reserve', 3))
  assert.equal(s.discard('a'), true)
  assert.equal(s.stats().active + s.stats().holds, 0)
  assert.throws(() => s.register('a'))
  s.discard('b')
  assert.equal(s.request(apply('other', 'z')).reason, 'unavailable')
  w.dispose()
  assert.equal(s.stats().operations, 0)
  assert.equal(s.request(apply('other', 'z')).reason, 'closed')
})
test('checkpoint, re-open at phase, no renewal or replay, no writes on read, no legacy slots', () => {
  const cells = new Map([['old', 'unchanged']])
  const storage = () => ({ getItem: (k) => cells.get(k) ?? null, setItem: (k, v) => cells.set(k, v) })
  const store = attributeCheckpoint(recipe, { app: 'proof', storage, revision: 'r1', session: 's' })
  const { s, step } = setup()
  s.request(apply('p', 'restore'))
  s.request(fuel('r', 'reserve', 2))
  step(3)
  s.pause()
  const saved = s.checkpoint()
  assert.equal(store.write(saved, { expectedSerial: 0 }).status, 'ok')
  const copy = new Map(cells)
  const b = setup(() => true, store.read().value)
  assert.deepEqual(cells, copy)
  assert.equal(b.s.paused, true)
  b.s.pause(false)
  assert.equal(b.v('fuel'), 8)
  assert.equal(b.s.request(apply('p', 'restore')).reason, 'duplicate')
  b.step()
  assert.equal(b.v('fuel'), 9)
  b.step(2)
  assert.equal(b.v('fuel'), 10)
  assert.equal(b.s.stats().active + b.s.stats().holds, 0)
  assert.equal(store.write(b.s.checkpoint(), { expectedSerial: 0 }).status, 'conflict')
  const c = setup(() => true, b.s.checkpoint())
  c.step(10)
  assert.equal(c.s.events().length, 0)
  assert.equal(c.s.request(apply('p', 'restore')).reason, 'duplicate')
  assert.equal(cells.get('old'), 'unchanged')
  for (const edit of [
    (x) => x.version++,
    (x) => (x.extra = true),
    (x) => (x.tick = 99),
    (x) => (x.recipeId = 'wrong'),
    (x) => (x.session = 'old'),
    (x) => x.seen.pop(),
    (x) => (x.entities[1].current.fuel = 11),
    (x) => (x.entities[1].holds[0].amount = 9),
    (x) => (x.entities[1].active[0].source = 'ghost'),
    (x) => (x.entities[1].active[0].strength = 0.1),
  ]) {
    const bad = structuredClone(saved)
    edit(bad)
    assert.throws(() => setup(() => true, bad))
    assert.equal(store.write(bad).status, 'invalid')
  }
  assert.deepEqual(cells, copy)
})
test('preview and scrub have no host access and never change the live state', () => {
  let calls = 0
  const { s } = setup(() => {
    calls++
    return true
  })
  const before = s.checkpoint()
  const scrub = (ticks) =>
    previewAttributes(recipe, {
      entities: [{ id: 'a' }, { id: 'b' }],
      requests: [apply('x', 'z')],
      ticks,
    })
  assert.equal(scrub(7).entities[1].attributes.n.effective, 4)
  assert.equal(scrub(0).entities[1].attributes.n.effective, 7)
  assert.deepEqual(s.checkpoint(), before)
  assert.equal(calls, 0)
})

test('additive migration retains absolute times, funds and consumed identities', async () => {
  const { migrateAttributeCheckpoint } = await import('@travessia/engine/attributes')
  const { s, step } = setup()
  s.request(apply('p', 'restore'))
  step(3)
  const saved = s.checkpoint(),
    next = structuredClone(recipe)
  next.attributes.push({ id: 'other', ...number })
  const migrated = migrateAttributeCheckpoint(recipe, next, 's', saved)
  const newSession = attributeSession(next, {
    session: 's',
    authorize: () => true,
    checkpoint: migrated,
  })
  assert.equal(newSession.inspect('b').attributes.other.current, 4)
  assert.equal(newSession.request(apply('p', 'restore')).reason, 'duplicate')
  assert.equal(newSession.inspect('b').active[0].end, 6)
  next.effects.at(-1).duration++
  assert.throws(() => migrateAttributeCheckpoint(recipe, next, 's', saved), /incompatible/)
  assert.deepEqual(s.checkpoint(), saved)
})
test('bounded history never evicts replay protection, even across reload', () => {
  const { s } = setup()
  for (let i = 0; i < 4096; i++) assert.equal(s.request(fuel('op' + i, 'recover', 1)).status, 'accepted')
  assert.equal(s.stats().history, 128)
  const { s: restored } = setup(() => true, s.checkpoint())
  assert.equal(restored.request(fuel('op0', 'recover', 1)).reason, 'duplicate')
  assert.equal(restored.request(fuel('extra', 'recover', 1)).reason, 'quota')
})
