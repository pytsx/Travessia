import test from 'node:test'
import assert from 'node:assert/strict'
import { createBehavior, behaviorBatch } from '../engine/src/behavior/runtime.js'
const self = { x: 0, z: 0, yaw: 0, grounded: true }
const bind = { actor: 'fox', visit: 'valley', home: self, seed: 7 }
const event = { sourceId: 'bell', kind: 'sound', position: { x: 0, z: -4 }, radius: 4 }
const senses = { range: 10, halfAngle: 1, memory: 0.5, capacity: 2 }
const state = (id, action = { kind: id }, hold = 0) => ({ id, action, hold })
const edge = (from, to, priority, fact, value, extra = {}) => ({
  id: from + '.' + to,
  from,
  to,
  priority,
  when: [{ fact, op: 'eq', value }],
  ...extra,
})
const recipe = {
  version: 1,
  id: 'listen',
  initial: 'rest',
  senses,
  inputs: ['danger'],
  states: [state('rest'), state('search', undefined, 3), state('alert')],
  transitions: [
    edge('rest', 'search', 1, 'mode', 'investigate'),
    edge('rest', 'alert', 2, 'danger', true, { cooldown: 10 }),
    edge('search', 'alert', 2, 'danger', true),
    edge('alert', 'rest', 1, 'danger', false),
    edge('search', 'rest', 1, 'mode', 'idle'),
  ],
}
const make = (opts) => createBehavior(recipe, { ...bind, ...opts })
const frame = (danger, events = []) => ({ self, inputs: { danger }, events })
test('priority, commitment, authorized interrupt, cooldown and bounded diagnostics', () => {
  let ok = false
  const b = make({ interrupt: () => ok })
  assert.equal(b.step(frame(true, [event])).priority, 2)
  assert.equal(b.step(frame(false)).state, 'alert')
  ok = true
  assert.equal(b.step(frame(false)).state, 'rest')
  assert.equal(b.step(frame(true)).state, 'search')
  for (let i = 0; i < 2; i++) assert.equal(b.step(frame(true)).state, 'search')
  assert.equal(b.step({ ...frame(true), committed: true }).kind, 'wait')
  assert.equal(b.step(frame(true)).state, 'alert')
  for (let i = 0; i < 210; i++) b.step(frame(i % 2 === 0))
  assert.equal(b.inspect().history.length, 32)
  const c = make()
  c.step(frame(true))
  c.step(frame(false))
  for (let i = 0; i < 8; i++) assert.equal(c.step(frame(true)).state, 'rest')
  assert.equal(c.step(frame(true)).state, 'alert')
})
test('pause, save/load, rebasing, visit isolation, expiration and despawn', () => {
  const b = make(),
    e = structuredClone(event)
  b.step(frame(false, [e]))
  e.position.z = 712
  b.rebase(2, -1)
  b.pause()
  assert.equal(b.step(frame(true)), null)
  const checkpoint = JSON.parse(JSON.stringify(b.checkpoint()))
  const options = { checkpoint, home: { x: 2, z: -1 } }
  for (const patch of [
    { visit: 'other' },
    { seed: 2 },
    { actor: 'dog' },
    { checkpoint: { ...checkpoint, version: 2 } },
    { checkpoint: { ...checkpoint, data: { ...checkpoint.data, tick: -1 } } },
  ])
    assert.throws(() => make({ ...options, ...patch }))
  const c = make(options)
  b.pause(false)
  c.pause(false)
  assert.deepEqual(c.inspect().memory[0].position, { x: 2, z: -5 })
  for (let i = 0; i < 40; i++) assert.deepEqual(b.step(frame(false)), c.step(frame(false)))
  assert.equal(c.inspect().state, 'rest')
  c.dispose()
  c.dispose()
  assert.throws(() => c.step(frame(false)))
  assert.equal(make({ actor: 'dog' }).inspect().memory.length, 0)
})
test('sight grants, occlusion, no hidden target tracking, bounded events and live resume', () => {
  const batch = behaviorBatch({ budget: 1 })
  let rays = 0
  const target = { id: 'lamp', x: 0, z: -3 },
    f = {
      self,
      target,
      clear: () => {
        rays++
        return true
      },
    }
  const a = make(),
    b = make({ actor: 'dog' })
  const rows = [
    { behavior: a, frame: f },
    { behavior: b, frame: f },
  ]
  batch.step(rows)
  batch.step(rows)
  assert.equal(rays, 2)
  const c = make({ checkpoint: a.checkpoint() })
  target.z = -7
  assert.deepEqual(a.step({ self }), c.step({ self }))
  const i = a.step({ ...f, sample: true, clear: () => false })
  assert.equal(i.goal.z, -3)
  assert.equal(a.step({ self, invalid: ['lamp'] }).goal, null)
  assert.equal(make().step({ ...f, sample: true, target: { ...target, z: 5 } }).mode, 'idle')
  assert.equal(make().step(frame(false, [{ ...event, radius: 0 }])).mode, 'idle')
  assert.throws(() => batch.step([rows[0], rows[0]]))
})
test('capability fallback, stale results, cancellation and no replay on restore', () => {
  const r = {
    ...recipe,
    states: [state('rest', { kind: 'request', capabilities: ['signal', 'wave'] })],
    transitions: [],
  }
  const b = createBehavior(r, bind)
  const first = b.step({ self, capabilities: ['wave'] })
  assert.equal(first.capability, 'wave')
  const c = createBehavior(r, { ...bind, checkpoint: b.checkpoint() })
  assert.equal(c.step({ self, capabilities: ['wave'] }).status, 'cancelled')
  const second = b.step({ self, capabilities: ['wave'] })
  assert.equal(b.feedback(first, 'completed'), false)
  assert.equal(b.feedback(second, 'rejected', 'denied'), true)
  assert.equal(b.step({ self, capabilities: ['signal'] }).kind, 'wait')
  assert.equal(createBehavior(r, bind).step({ self }).reason, 'unsupported')
})
test('region exploration varies only by seed, patrol advances only at arrival', () => {
  const run = (action, seed = 1) =>
    createBehavior({ ...recipe, states: [state('rest', action)], transitions: [] }, { ...bind, seed }).step({
      self,
    }).goal
  const explore = { kind: 'explore', region: { min: { x: -5, z: -5 }, max: { x: 5, z: 5 } } }
  assert.deepEqual(run(explore), run(explore))
  assert.notDeepEqual(run(explore), run(explore, 2))
  assert.deepEqual(
    run({
      kind: 'patrol',
      points: [
        { x: 0, z: 0 },
        { x: 1, z: 3 },
      ],
    }),
    { x: 1, z: 3 },
  )
})
