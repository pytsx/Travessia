import { test } from 'node:test'
import assert from 'node:assert/strict'
import { finishes } from '@travessia/engine/architecture'
import { surfaceRecipe, surfaceBytes } from '@travessia/engine/pbr-surfaces'
import bindings from '../tools/surface-study/architecture.json' with { type: 'json' }
import recipes from '../tools/surface-study/recipes.json' with { type: 'json' }

test('metric finish proposals reference native architecture slots without constructing a scene', () => {
  assert.equal(bindings.version, 1)
  for (const [slot, input] of Object.entries(bindings.slots)) {
    assert.ok(Object.hasOwn(finishes, slot))
    const recipe = surfaceRecipe(input)
    assert.equal(recipe.opacity, 1)
    assert.equal(recipe.scale, 1)
    assert.ok(recipe.detail.meters > 0)
  }
  for (const [slot, id] of Object.entries({
    wall: 'ashlar',
    tile: 'clay',
    wood: 'oak',
    metal: 'iron',
  })) {
    assert.deepEqual(bindings.slots[slot], recipes[id])
  }
  const count = Object.keys(bindings.slots).length
  assert.ok(2 * count * surfaceBytes(1) < 16 * 1024 ** 2)
  assert.ok(count * surfaceBytes(2) > 16 * 1024 ** 2)
})
test('study JSON reopens without visual parameter drift', () => {
  for (const recipe of Object.values(recipes)) {
    const r = surfaceRecipe(recipe)
    assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(r))), r)
  }
})
