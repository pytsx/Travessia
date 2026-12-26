import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, makeWorld, simulate, validate } from '../studio/world.js'

const object = (id, kind, extra = {}) => ({
  id,
  kind,
  x: 0,
  y: 0,
  z: 0,
  scale: 1,
  yaw: 0,
  solid: true,
  ...extra,
})

test('Studio gera o mesmo relevo pela semente e reconstrói o corte ao editar fundações', () => {
  assert.equal(makeWorld(blank()).field.height(5, 5), 0)
  const world = { ...blank(), relief: 'hills', entities: [object(1, 'platform')] }
  const first = makeWorld(validate(world))
  assert.deepEqual(first.field.heights, makeWorld(world).field.heights)
  assert.ok(first.foundations.get(1).height > 0)
  assert.notDeepEqual(first.field.heights, makeWorld({ ...world, entities: [] }).field.heights)
  assert.throws(() => validate({ ...world, entities: [object(1, 'block'), object(1, 'ball')] }))
})

test('Studio usa o alcance contínuo do projétil e permite repetir a física a partir da cena editada', () => {
  const world = {
    ...blank(),
    entities: [object(1, 'ball', { y: 2 }), object(2, 'block', { x: 4 })],
  }
  const ground = makeWorld(world)
  const sim = simulate(world, ground)
  assert.throws(() => sim.impulse(1))
  for (let frame = 0; frame < 60; frame++) sim.step(1 / 60)
  assert.equal(sim.positions()[0].y, 0)
  sim.fire({ x: -3, y: 0.5, z: 0 }, { x: 1, y: 0, z: 0 }, 250, 0)
  sim.step(1 / 60)
  assert.equal(sim.stats.lastHit, 'Esfera física #1')
  let farthest = 0
  for (let frame = 0; frame < 90; frame++) {
    sim.step(1 / 60)
    farthest = Math.max(farthest, sim.positions()[0].x)
  }
  assert.ok(sim.stats.contacts > 0)
  assert.ok(farthest > 2 && farthest <= 3.001)
  assert.deepEqual(simulate(world, ground).positions()[0], { id: 1, x: 0, y: 2, z: 0 })
})
