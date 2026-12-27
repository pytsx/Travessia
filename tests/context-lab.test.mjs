import assert from 'node:assert/strict'
import test from 'node:test'
import { session, bell } from '../tools/behavior/session.js'
async function trace(hz, receive) {
  const s = await session(undefined, { receive }),
    track = []
  try {
    for (let f = 1; f <= hz * 11; f++) {
      s.world.step(1 / hz)
      if (f % hz === 0)
        track.push(
          s.agents.map((a) => [a.body.x, a.body.z, a.yaw, a.intent.state, a.intent.mode, a.state.cycles]),
        )
    }
    assert.equal(s.world.ticks, 660)
    assert.equal(s.struck, 72)
    return {
      track,
      stats: s.stats(),
      transitions: s.agents.map((a) => a.behavior.inspect().history.filter((e) => e.from !== e.to)),
    }
  } finally {
    s.world.dispose()
  }
}
test('same native interaction in A/B, Detour, KCC, real rigs and fixed clock at 30/60/144 Hz', async () => {
  const before = await trace(60, false),
    after = await trace(60, true)
  assert.deepEqual(before.transitions, [[], []])
  assert.deepEqual(
    after.transitions.map((t) => t.map((e) => e.to)),
    [
      ['alert', 'investigate', 'inspect', 'home', 'rest', 'patrol'],
      ['alert', 'escape', 'watch', 'home', 'rest'],
    ],
  )
  const [dog, fox] = after.track[4]
  assert.ok(Math.hypot(dog[0] - bell.x, dog[1] - bell.z) < 0.24)
  assert.ok(fox[0] > 3.5)
  assert.ok(
    after.stats.detours >= 2 && after.stats.rays > 0 && after.stats.rays < 40 && after.stats.fallbacks === 0,
  )
  for (const hz of [30, 144]) assert.deepEqual(await trace(hz, true), after)
})

import { ActorPool } from '@travessia/engine'
import { createBehavior, compileBehavior } from '@travessia/engine/behavior'
import { defaults } from '../tools/behavior/session.js'
test('one shared plan, pool slot reissued without target or delayed result', () => {
  const plan = compileBehavior(defaults[0])
  assert.equal(compileBehavior(plan), plan)
  const pool = new ActorPool({
    archetype: () => 'dog',
    bind(slot, actor) {
      slot.owner = actor.behavior
    },
    detach(slot) {
      slot.owner = null
    },
  })
  const self = { x: 1, z: 0 }
  const make = (actor) => ({ behavior: createBehavior(plan, { actor, visit: 'yard', home: self }) })
  const first = make('one'),
    next = make('two')
  pool.reserve(first, () => ({}))
  const slot = pool.acquire(first)
  const stale = slot.owner.step({ self, events: [{ kind: 'sound', sourceId: 'bell', position: bell }] })
  assert.equal(stale.source, 'bell')
  pool.release(slot)
  first.behavior.dispose()
  assert.equal(pool.acquire(next), slot)
  assert.equal(slot.owner.step({ self }).source, null)
  assert.equal(slot.owner.feedback(stale, 'completed'), false)
  pool.retire(slot)
  next.behavior.dispose()
})
