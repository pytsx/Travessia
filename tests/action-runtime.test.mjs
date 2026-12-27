import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld } from '@travessia/engine'
import { actionRuntime, compileAction, nativeActions } from '@travessia/engine/actions'
const entry = { actor: 'actor' }
const track = {
  id: 'pressure',
  phase: 'ready',
  offset: 0,
  ticks: 60,
  use: 'presentation-progress',
  version: 1,
  params: { intensity: 1 },
  mask: [],
  priority: 1,
  curve: 'linear',
  fade: 0,
}
const doc = {
  version: 1,
  id: 'study',
  revision: 1,
  seed: 9,
  inputs: entry,
  facts: { open: 'flag' },
  policy: { concurrency: 'deny', suspend: 'pause', release: 6 },
  phases: [
    { id: 'ready', ticks: 51 },
    { id: 'follow', ticks: 9 },
  ],
  tracks: [track],
  markers: [0, 2, 3, 51].map((n) => ({
    id: 'event-' + n,
    phase: n === 51 ? 'follow' : 'ready',
    offset: n % 51,
    use: 'send',
    version: 1,
    when: { fact: 'open', equals: true },
  })),
}
const options = { edge: 1, facts: { open: true } }
function create({ mode = 'live', request, inspect, acquire, recipe = doc } = {}) {
  const requests = [],
    state = { leases: 0 }
  const lib = nativeActions({
    ports: ['send'],
    acquire:
      acquire ??
      (() => {
        state.leases++
        return {
          release() {
            state.leases--
          },
          progress(v) {
            state.v = v
          },
        }
      }),
  })
  const plan = compileAction(recipe, lib.registry)
  const host = {
    request: (r) => {
      requests.push(r)
      return request ? request(r) : true
    },
    inspect: inspect ?? (() => true),
  }
  const runtime = actionRuntime({
    ...lib,
    mode,
    session: 'test',
    host: mode === 'live' ? host : undefined,
    limit: 1,
  })
  return { host, requests, state, runtime, plan, start: (o = options) => runtime.start(plan, entry, o) }
}
test('native fixed clock gives exact marker crossings at 10/30/60/120 Hz including dispatch at start', () => {
  for (const hz of [10, 30, 60, 120]) {
    const { start, requests, state } = create(),
      instance = start()
    const world = createWorld([
      {
        step() {
          instance.tick()
        },
      },
    ])
    for (let i = 0; i < hz; i++) world.step(1 / hz)
    assert.equal(world.ticks, 60)
    assert.equal(instance.inspect().state, 'finished')
    assert.equal(state.leases, 0)
    assert.deepEqual(
      requests.map((r) => r.tick),
      [0, 2, 3, 51],
    )
    assert.equal(new Set(requests.map((r) => r.token)).size, 4)
    world.dispose()
  }
})
test('held edges, replacement, pause, reset, quota and bounded release never replay', () => {
  const a = create({ recipe: { ...doc, policy: { ...doc.policy, concurrency: 'replace' } } })
  const s = a.start()
  assert.equal(a.start(), null)
  assert.equal(a.runtime.start(a.plan, { actor: 'second' }, options), null)
  assert.ok(s.pause())
  assert.ok(!s.pause())
  s.tick(56)
  assert.equal(s.inspect().tick, 0)
  assert.ok(s.resume())
  assert.ok(!s.resume())
  s.tick(3)
  const next = a.start({ ...options, edge: 2 })
  assert.equal(s.inspect().reason, 'replaced')
  assert.equal(a.state.leases, 1)
  assert.ok(next.cancel('focus'))
  assert.ok(!next.cancel())
  next.tick(6)
  assert.equal(a.state.leases, 0)
  assert.equal(next.inspect().events.filter((e) => e.type === 'cancel').length, 1)
  assert.equal(a.requests.length, 4)
  a.runtime.reset()
  assert.equal(a.start(), null)
  a.runtime.dispose()
  assert.throws(() => a.start())
})
test('preview cannot own a host, denial, revoked target and unavailable slots fail closed', () => {
  const p = create({ mode: 'preview' })
  const v = p.start()
  v.tick(55)
  assert.equal(p.requests.length, 0)
  assert.equal(v.inspect().events.filter((e) => e.type === 'preview').length, 4)
  assert.throws(() => actionRuntime({ mode: 'preview', host: p.host, session: 's', present: () => {} }))
  for (const setup of [{ request: (r) => r.tick !== 2 }, { inspect: (r) => r.tick < 2 }, {}]) {
    const a = create(setup),
      s = a.start()
    s.tick(59, () => ({ open: false }))
    assert.deepEqual(
      a.requests.map((r) => r.tick),
      [0],
    )
    assert.equal(a.state.leases, 0)
  }
  const a = create({ request: () => false }),
    s = a.start()
  s.tick(59)
  assert.equal(s.inspect().reason, 'denied')
  assert.equal(a.requests.length, 1)
  assert.equal(create({ acquire: () => null }).start(), null)
})
test('exceptions and attempted reentrant dispatch consume once and release leases', () => {
  let s
  const a = create({ request: (r) => (r.tick === 0 ? true : s.tick(3)) })
  s = a.start()
  assert.throws(() => s.tick(10), /recursive/)
  assert.equal(a.state.leases, 0)
  s.tick(30)
  assert.equal(a.requests.length, 2)
  s.dispose()
  s.dispose()
})
test('native mask, occupied hand, invalid joint, invalid facts and version rejected without acquiring a slot', () => {
  const t = {
    ...track,
    use: 'hand-point-r',
    params: { hand: 'r', intensity: 0.8 },
    mask: ['index'],
    fade: 4,
  }
  const a = create({ recipe: { ...doc, tracks: [t] } })
  assert.throws(() => a.start({ ...options, facts: { open: 1 } }))
  assert.equal(a.start({ ...options, occupied: ['r'] }), null)
  assert.equal(a.requests.length, 0)
  assert.equal(a.state.leases, 0)
  for (const patch of [{ mask: ['nose'] }, { version: 12 }, { use: 'face-invalid' }])
    assert.throws(() => create({ recipe: { ...doc, tracks: [{ ...t, ...patch }] } }))
})
test('camera is opt-in, a revoked target suppresses subsequent ports and early cancellation never emits', () => {
  const a = create({ inspect: (r) => r.tick < 3 })
  const s = a.start()
  s.tick(60)
  assert.equal(s.inspect().reason, 'unavailable')
  assert.deepEqual(
    a.requests.map((r) => r.tick),
    [0, 2],
  )
  const b = create({ recipe: { ...doc, markers: doc.markers.slice(-1) } })
  const held = b.start()
  held.tick(50)
  held.cancel()
  held.tick(10)
  assert.equal(b.requests.length, 0)
  const fired = b.start({ ...options, edge: 2 })
  fired.tick(51)
  fired.cancel()
  fired.tick(10)
  assert.equal(b.requests.length, 1)
})
test('a masked native gesture leaves all unrelated joints, the occupied arm and the base pose untouched', async () => {
  const { actor, humans } = await import('./body-rig.mjs')
  const { rig, clips } = actor()
  const base = humans.groundActionMotion(rig, clips, { floor: () => 0 })
  const body = { x: 0, y: 0, z: 0, yaw: Math.PI, moving: 0, grounded: true }
  let baseline
  const snapshot = () =>
    Object.fromEntries(Object.entries(rig.bones).map(([id, b]) => [id, b.quaternion.toArray()]))
  const a = create({
    mode: 'preview',
    acquire: () => ({
      body,
      bones: rig.bones,
      clips,
      base(dt, b) {
        base(dt, b)
        baseline = snapshot()
      },
      release() {},
    }),
    recipe: {
      ...doc,
      tracks: [
        { ...track, use: 'hand-fist-r', params: { hand: 'r', intensity: 1 }, mask: ['index'], fade: 4 },
      ],
    },
  })
  const s = a.start({ ...options, occupied: ['l'] })
  s.tick(31)
  const current = snapshot()
  const changed = Object.keys(current).filter(
    (k) => JSON.stringify(current[k]) !== JSON.stringify(baseline[k]),
  )
  assert.ok(changed.length > 0)
  assert.ok(
    changed.every((k) => k.includes('index') && k.endsWith('_r')),
    String(changed),
  )
  s.dispose()
  rig.skeleton.dispose()
})
test('host facts choose a variant once while release eligibility is checked at the current tick', () => {
  const selected = { ...track, when: { fact: 'open', equals: true } }
  const a = create({ recipe: { ...doc, tracks: [selected], markers: doc.markers.slice(-1) } })
  const s = a.start()
  s.tick(50)
  assert.ok(a.state.v > 0.8)
  s.tick(1, { open: false })
  assert.equal(a.requests.length, 0)
  assert.equal(s.inspect().reason, 'denied')
  s.dispose()
})
test('admitted off-hand reservations keep the native trunk at base and cannot be released by mutating input', async () => {
  const { actor, humans } = await import('./body-rig.mjs')
  const { bodyClips, createBodyActions } = await import('@travessia/engine/body-actions')
  const { rig, clips } = actor()
  const motion = humans.groundActionMotion(rig, clips, { floor: () => 0, contextual: bodyClips })
  const base = () =>
    ['spine_01', 'spine_02', 'spine_03', 'hand_l'].map((k) => rig.bones[k].quaternion.toArray())
  let before
  const pose = createBodyActions(rig, clips, (dt, b, { composeBody, ...other }) =>
    motion(dt, b, {
      ...other,
      composeBody(upper) {
        before = base()
        composeBody(upper)
      },
    }),
  )
  const a = create({
    mode: 'preview',
    acquire: () => ({
      body: { x: 0, y: 0, z: 0, yaw: Math.PI, moving: 0, grounded: true },
      pose,
      release() {},
    }),
    recipe: {
      ...doc,
      tracks: [
        { ...track, use: 'body-greet', curve: 'smooth', params: { hand: 'r', intensity: 1 }, fade: 5 },
      ],
    },
  })
  const occupied = ['l', 'camera']
  const s = a.start({ ...options, occupied })
  occupied.length = 0
  s.tick(27)
  assert.deepEqual(base(), before)
  s.dispose()
  rig.skeleton.dispose()
})
test('rebasing live coordinates preserves identity and consumes exactly once, removed targets cannot retarget', () => {
  let target = 'box',
    offset = 0
  const a = create({
    inspect: ({ inputs }) => inputs.target === target,
    request: (r) => r.inputs.target === target && offset === 500,
    recipe: { ...doc, inputs: { actor: 'actor', target: 'target' }, markers: doc.markers.slice(-1) },
  })
  const input = { actor: 'actor', target: 'box' }
  const s = a.runtime.start(a.plan, input, options)
  s.tick(25)
  s.pause()
  offset = 500
  s.resume()
  s.tick(34)
  assert.equal(a.requests.length, 1)
  assert.equal(a.requests[0].tick, 51)
  s.dispose()
  const b = a.runtime.start(a.plan, input, { ...options, edge: 2 })
  b.tick(49)
  target = 'substitute'
  input.target = 'substitute'
  b.tick(8)
  assert.equal(b.inspect().reason, 'unavailable')
  assert.equal(a.requests.length, 1)
  a.runtime.dispose()
})
