import test from 'node:test'
import assert from 'node:assert/strict'
import { terrainGrid } from '@travessia/engine'
import { cityMap } from '../games/aurora/src/map.js'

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
test('Semente reproduz o relevo, lotes, fundações e passagens da cidade', () => {
  const city = cityMap(17836),
    repeat = cityMap(17836),
    other = cityMap(42)
  assert.deepEqual(city.lots, repeat.lots)
  assert.notEqual(city.height(6, 34), other.height(6, 34))
  for (const blocks of city.lots.values()) {
    const first = blocks[0].footing
    if (blocks[0].lane) assert(!city.occupied(first.x + first.width / 2 + 4, first.z, 1.95))
    for (const { footing: f } of blocks) {
      assert(city.occupied(f.x, f.z, 0.36))
      for (const dx of [-0.5, 0, 0.5])
        for (const dz of [-0.5, 0, 0.5]) {
          const h = city.height(f.x + dx * f.width, f.z + dz * f.depth)
          assert(h <= f.level + 0.00001 && h >= f.y - f.height / 2)
        }
    }
  }
})
