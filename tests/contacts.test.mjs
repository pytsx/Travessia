import { test } from 'node:test'
import assert from 'node:assert/strict'
import { castDisc, createPhysics } from '@travessia/engine'

test('Varredura ordena impactos, considera a altura e a entrada no topo', () => {
  const near = { x: 0, z: 2, r: 0.2 },
    far = { x: 0, z: 4, r: 0.2 }
  const from = { x: 0, y: 4, z: 0 },
    to = { x: 0, y: 0, z: 5 }
  assert.equal(castDisc(from, to, [far, near]).body, near)
  assert.equal(castDisc(from, to, [near, far], 0, () => ({ min: 0, max: 1 })).body, far)
  assert.equal(
    castDisc({ ...from, z: 2 }, { ...to, z: 2 }, [near], 0, () => ({ min: 0, max: 1 })).fraction,
    0.75,
  )
  assert.equal(
    castDisc(from, to, [near], 0, () => null),
    null,
  )
  assert.equal(castDisc(from, from, [near]), null)
})
test('Dois corpos rápidos trocam impulso sem atravessar o contato', () => {
  const p = createPhysics()
  const a = p.addBody({ x: -4, z: 0, r: 0.2, vx: 480, bounce: 1 })
  const b = p.addBody({ x: 4, z: 0, r: 0.2, vx: -240, bounce: 1, mass: 2 })
  const [hit] = p.step(1 / 60)
  assert.ok(hit.time > 0 && hit.time < 1 / 60)
  assert.ok(a.x < b.x && a.vx < 0 && b.vx > 0)
  assert.ok(Math.abs(a.vx + 2 * b.vx) < 1e-6)
  assert.equal(p.removeBody(a), true)
  assert.throws(() => p.applyImpulse(a, 1, 1))
  p.dispose()
  assert.equal(p.raycast({ x: -9, z: 0 }, { x: 9, z: 0 }), null)
})
test('Sensor registra a passagem uma vez sem bloquear e o atrito dissipa o deslizamento', () => {
  const p = createPhysics()
  const b = p.addBody({ x: 0, z: 0, r: 0.2, friction: 1 })
  p.addBody({ x: 1, z: 0, r: 0.1, mass: 0, sensor: true })
  p.addBody({ x: 3, z: 0.26, r: 0.2, mass: 0, bounce: 0, friction: 1 })
  p.applyImpulse(b, 100, 10)
  const hits = p.step(0.05)
  assert.equal(hits.length, 2)
  assert.equal(hits[0].sensor, true)
  assert.equal(hits[1].sensor, false)
  assert.ok(Math.abs(b.vz) < 0.01 && Math.abs(b.vx) < 0.01)
  assert.equal(p.raycast({ x: 0, z: 0 }, { x: 5, z: 0 }).body.sensor, true)
})
test('Restrição limita distância ao ponto de ancoragem e preserva velocidade tangencial', () => {
  const p = createPhysics()
  const b = p.addBody({ x: 1, z: 0, r: 0.1, vx: 12, vz: 2, tether: { x: 0, z: 0, length: 1 } })
  p.step(0.04)
  assert.ok(Math.abs(Math.hypot(b.x, b.z) - 1) < 1e-6)
  assert.ok(Math.abs(b.x * b.vx + b.z * b.vz) < 1e-6)
  assert.ok(b.vz > 0)
  assert.throws(() => p.addBody({ x: 0, z: 0, r: 0 }))
  assert.throws(() => p.step(Infinity))
})
