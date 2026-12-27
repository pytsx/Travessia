import test from 'node:test'
import assert from 'node:assert/strict'
import { Voyage } from '../src/voyage.js'
import { angle, turn, dist, clamp, fixedStep } from '@travessia/engine'
test('same inputs every tick through nine rescues and docking with opt-in swimmers', () => {
  const a = new Voyage(false, { contextual: false }),
    b = new Voyage(false, { contextual: true })
  const kinds = new Set()
  let ticks = 0
  function snapshot(g) {
    return [
      g.time,
      g.quest,
      g.state,
      g.people,
      g.integrity,
      g.transfer,
      g.target.name,
      g.boat,
      g.survivors.map((p) => [p.x, p.z, p.yaw, p.seat, p.boarded, p.senses]),
    ]
  }
  function pilot(goal, assist = false) {
    for (let n = 0; n < 2700; n++) {
      const error = turn(a.boat.yaw, angle(a.boat, goal))
      const stop = dist(a.boat, goal) < 4.6
      const command = {
        helm: stop ? 0 : clamp(error * 2, -1, 1),
        power: Math.abs(error) < 0.27 && !stop ? 1 : 0,
        brake: stop || Math.abs(error) > 0.44,
        assist,
      }
      a.tick(fixedStep, command)
      b.tick(fixedStep, command)
      ticks++
      assert.deepEqual(snapshot(a), snapshot(b))
      for (const p of b.pending) kinds.add(p.response.inspect().intent.kind)
      if (assist ? a.target !== goal || a.state === 'won' : stop) return
    }
    assert.fail('route timed out')
  }
  for (const point of [3, [-59, 15], 4, [-24, -8], [18, -9], 2, [35, 65], [-40, 73], 1]) {
    if (Array.isArray(point)) pilot({ x: point[0], z: point[1] })
    else for (let i = 0; i < point; i++) pilot(a.target, true)
  }
  assert.equal(b.state, 'won')
  assert.equal(b.people, 9)
  assert.deepEqual(a.objectiveState, b.objectiveState)
  assert.ok(b.survivors.every((p) => !p.response))
  assert.ok(kinds.has('retreat') && kinds.has('follow'))
  console.log('Matched rescue ticks', ticks)
})
