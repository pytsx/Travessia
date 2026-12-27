import test from 'node:test'
import assert from 'node:assert/strict'
import { terrainGrid } from '@travessia/engine'

test('Fundação recorta o alto, sustenta o vão e preserva o terreno distante', () => {
  const terrain = terrainGrid(10, 20, (x, z) => x + 0.25 * z)
  const f = terrain.foundation(0.25, 0, 4, 3, 0, 2)
  for (let x = -1.75; x <= 2.25; x += 0.25)
    for (let z = -1.5; z <= 1.5; z += 0.25) {
      const h = terrain.height(x, z)
      assert(h <= f.level && h >= f.y - f.height / 2)
    }
  assert.equal(terrain.height(-1, 0), -1)
  assert.equal(terrain.height(9, 0), 9)
  assert.throws(() => terrain.foundation(10, 0, 2, 2), RangeError)
})
