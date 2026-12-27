import test from 'node:test'
import assert from 'node:assert/strict'
import { defineInteractionActions, worldInteractions } from '@travessia/engine'

const makeDefinition = (id = 'use', changes = {}) => ({ id, range: 3, height: 1,
  halfAngle: Math.PI / 3, durationTicks: 4, commitTick: 2, ...changes })
const target = (id, x, z, extra = {}) => ({ id, actionId: 'use', position: { x, y: 1, z }, ...extra })
function fixture(changes = {}) {
  const actions = defineInteractionActions([makeDefinition(), makeDefinition('special', { priority: 2 }),
    makeDefinition('shared', { exclusive: false })])
  const poses = new Map([['a', { x: 0, y: 1, z: 0, yaw: 0 }], ['b', { x: .5, y: 1, z: 0, yaw: 0 }]])
  const host = { choices: [target('one', 0, -2)], allowed: true, visible: true, success: true }
  const results = []
  const runtime = worldInteractions({ actions, actor: source => poses.get(source),
    candidates: () => host.choices, authorize: () => host.allowed,
    visible: () => host.visible, commit: event => {
      if (host.success) results.push(event)
      return host.success
    }, ...changes })
  const ticks = n => { while (n--) runtime.step(runtime.tick + 1) }
  const request = (source, sequence = 1) => runtime.request(source, sequence, runtime.resolve(source))
  return { runtime, results, poses, host, ticks, request }
}
test('catalog validates immutable metadata and rejects malformed marker/IDs, not a gameplay DSL', () => {
  const raw = makeDefinition()
  const catalog = defineInteractionActions([raw])
  raw.range = 500
  assert.equal(catalog.use.range, 3)
  assert.ok(Object.isFrozen(catalog) && Object.isFrozen(catalog.use))
  for (const d of [makeDefinition('bad id'), makeDefinition('use', { commitTick: 5 }),
    makeDefinition('use', { halfAngle: 4 }), makeDefinition('use', { range: Infinity }),
    makeDefinition('use', { exclusive: 'yes' }), makeDefinition('use', { priority: .5 })])
    assert.throws(() => defineInteractionActions([d]), /Invalid/)
  assert.throws(() => defineInteractionActions([raw, raw]), /Invalid/)
})
test('resolution is read-only, filters range, cone, height, visibility and authority, ties stable under order', () => {
  const { runtime, host, results } = fixture()
  host.choices = [target('far', 0, -5), target('behind', 0, 1),
    target('high', 0, -1, { position: { x: 0, y: 4, z: -1 } }),
    target('b', .3, -2), target('a', -.3, -2)]
  assert.equal(runtime.resolve('a').targetId, 'a')
  host.choices.reverse()
  assert.equal(runtime.resolve('a').targetId, 'a')
  host.choices.push(target('priority', 0, -2.9, { actionId: 'special' }))
  assert.equal(runtime.resolve('a').targetId, 'priority')
  host.choices.push(target('target-priority', 0, -2.9, { priority: 3 }))
  assert.equal(runtime.resolve('a').targetId, 'target-priority')
  assert.equal(runtime.action('a'), null)
  assert.deepEqual(runtime.drainEvents(), [])
  host.visible = false
  assert.equal(runtime.resolve('a'), null)
  host.visible = true
  host.allowed = false
  assert.equal(runtime.resolve('a'), null)
  assert.equal(results.length, 0)
})
test('claim + fixed tick marker, request dedup and no replay after complete', () => {
  const { runtime, results, ticks, request } = fixture()
  const bChoice = runtime.resolve('b')
  const started = request('a')
  assert.equal(started.accepted, true)
  assert.equal(runtime.resolve('b'), null)
  assert.equal(runtime.request('b', 1, bChoice).accepted, false)
  for (let i = 0; i < 100; i++)
    assert.equal(runtime.request('a', 1, { targetId: 'one', actionId: 'use' }).reason, 'duplicate')
  ticks(1)
  assert.equal(results.length, 0)
  ticks(1)
  assert.equal(results.length, 1)
  assert.equal(results[0].tick, 2)
  assert.equal(results[0].token, started.token)
  assert.equal(runtime.action('a').committed, true)
  ticks(2)
  assert.equal(runtime.action('a'), null)
  assert.equal(runtime.request('a', 1, runtime.resolve('a')).reason, 'duplicate')
  assert.equal(request('b', 2).accepted, true)
  ticks(4)
  assert.equal(results.length, 2)
  assert.deepEqual(runtime.drainEvents().map(e => [e.phase, e.tick]),
    [['started',0],['committed',2],['ended',4],['started',4],['committed',6],['ended',8]])
  assert.throws(() => runtime.step(runtime.tick), /exactly once/)
})
test('stale prompt does not execute replacement, target disappearance/visibility/authority/movement cancel before marker', () => {
  for (const invalidate of [f => { f.host.choices = [] }, f => { f.host.visible = false },
    f => { f.host.allowed = false }, f => { f.poses.get('a').x = 8 }]) {
    const f = fixture()
    assert.ok(f.request('a').accepted)
    f.ticks(1); invalidate(f); f.ticks(3)
    assert.equal(f.results.length, 0)
    assert.equal(f.runtime.action('a'), null)
    assert.deepEqual(f.runtime.drainEvents().map(e => e.phase), ['started','cancelled'])
  }
  const { runtime, host, results, ticks } = fixture()
  const old = runtime.resolve('a')
  host.choices = [target('new', 0, -2)]
  assert.equal(runtime.request('a', 1, old).reason, 'unavailable')
  host.choices.push(target('one', 0, -2))
  assert.equal(runtime.request('a', 1, old).reason, 'duplicate')
  ticks(5)
  assert.equal(results.length, 0)
})
test('explicit cancel frees claim; after commit it ends without undoing host effect', () => {
  const { runtime, request, ticks, results } = fixture()
  request('a')
  assert.ok(runtime.cancel('a', 'input-lost'))
  assert.ok(request('b').accepted)
  ticks(2)
  assert.ok(runtime.cancel('b'))
  ticks(3)
  assert.equal(results.length, 1)
  assert.deepEqual(runtime.drainEvents().map(e => e.phase), ['started','cancelled','started','committed','ended'])
})
test('non-exclusive claims may coexist, but an exclusive action cannot overtake', () => {
  const { runtime, host, request, ticks, results } = fixture()
  host.choices = [target('one', 0, -2, { actionId: 'shared' })]
  assert.ok(request('a').accepted)
  assert.ok(request('b').accepted)
  host.choices.push(target('one', 0, -2, { actionId: 'use', priority: 9 }))
  ticks(4)
  assert.equal(results.length, 2)
  assert.ok(request('a', 2).accepted)
  assert.equal(runtime.action('a').actionId, 'use')
  assert.equal(runtime.resolve('b'), null)
})
test('host rejection produces no accepted/committed event; capacity, duplicate IDs and disposal are bounded', () => {
  const { runtime, request, ticks, host, results } = fixture({ actorCapacity: 1, eventCapacity: 2 })
  host.success = false
  request('a'); ticks(4)
  assert.equal(results.length, 0)
  assert.deepEqual(runtime.drainEvents().map(e => e.phase), ['started','cancelled'])
  assert.equal(request('b').reason, 'capacity')
  host.choices = [target('one', 0, -2), target('one', 0, -2)]
  assert.throws(() => runtime.resolve('a'), /Duplicate/)
  runtime.dispose(); runtime.dispose()
  assert.throws(() => runtime.resolve('a'), /disposed/)
})
test('host exception cannot retry a consumed token or retain an exclusive claim', () => {
  let effects = 0
  const { runtime, request, ticks } = fixture({ commit: () => { effects++; throw Error('host detached') } })
  assert.ok(request('a').accepted)
  assert.throws(() => ticks(2), /host detached/)
  assert.equal(request('a').reason, 'duplicate')
  assert.equal(runtime.action('a'), null)
  assert.ok(runtime.resolve('b'))
  ticks(4)
  assert.equal(effects, 1)
})
