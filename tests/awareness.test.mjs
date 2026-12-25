import { test } from 'node:test'
import assert from 'node:assert/strict'
import { awareness, observe, steer, blocked, moveBody } from '@travessia/engine'

test('Um som atrás do observador deixa uma lembrança limitada sem rastreamento oculto', () => {
  const self = { x: 0, z: 0, yaw: 0 },
    target = { x: 0, z: 6 },
    mind = awareness({ memory: 1 })
  assert.equal(observe(mind, 0, self, target), 'idle')
  assert.equal(observe(mind, 0.2, self, target, { noise: 8 }), 'investigate')
  target.x = 14
  assert.equal(observe(mind, 0.5, self, target), 'investigate')
  assert.equal(mind.point.x, 0)
  assert.equal(observe(mind, 1.21, self, target), 'idle')
})
test('Oclusão e frequência de observação respondem à distância', () => {
  function run(z) {
    const self = { x: 0, z: 0, yaw: 0 },
      target = { x: 0, z },
      mind = awareness()
    let rays = 0
    const clear = () => {
      rays++
      return false
    }
    for (let i = 0; i < 60; i++)
      assert.equal(observe(mind, i / 60, self, target, { clear }), 'idle')
    return rays
  }
  assert.ok(run(-3) <= 20)
  assert.ok(run(-10) <= 8)
  assert.equal(run(-30), 0)
})
test('Desvio determinístico completa a passagem ao redor de um obstáculo', () => {
  function traverse() {
    const p = { x: 0, z: 4, r: 0.38 },
      end = { x: 0, z: -4 },
      objects = [{ x: 0, z: 0, r: 1.45 }],
      state = {}
    const clear = (from, to, r) => blocked(objects, from, to, r)
    let steps = 0
    while (steps < 360 && Math.hypot(p.x, p.z + 4) > 0.2) {
      const angle = steer(state, steps / 60, p, end, p.r - 0.01, clear)
      moveBody(objects, p, Math.sin(angle) * 0.04, -Math.cos(angle) * 0.04, { x: 10, z: 10 })
      assert.ok(Math.hypot(p.x, p.z) >= 1.829)
      steps++
    }
    assert.ok(steps < 360)
    return { steps, p }
  }
  assert.deepEqual(traverse(), traverse())
})
