import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { surfaceBytes, surfacePool, surfaceRecipe } from '@travessia/engine/pbr-surfaces'
import { NoColorSpace, SRGBColorSpace } from '@travessia/engine/three'
import { compileLibrary } from '../studio/authoring/library.js'
import biomes from '../engine/assets/materials/biomes-v1.json' with { type: 'json' }

const signature = (m) => {
  const hash = createHash('sha256')
  for (const t of [m.map, m.normalMap, m.roughnessMap]) hash.update(t.image.data)
  return hash.digest('hex')
}
const channelMean = (texture, c) => {
  const { data } = texture.image
  let sum = 0
  for (let i = c; i < data.length; i += 4) sum += data[i]
  return sum / (data.length / 4)
}

test('environmental catalog uses existing PBR v1 and native Studio library format', () => {
  assert.equal(biomes.version, 1)
  assert.equal(biomes.items.length, 5)
  assert.equal(new Set(biomes.items.map(x => x.key)).size, 5)
  for (const { key, label, recipe } of biomes.items) {
    assert.match(key, /^[a-z][a-z0-9-]+$/)
    assert.ok(label.length > 0)
    const normalized = surfaceRecipe(recipe)
    assert.ok(Object.isFrozen(normalized) && Object.isFrozen(normalized.detail))
    assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(normalized))), normalized)
    assert.equal(normalized.metalness, 0)
    assert.equal(normalized.opacity, 1)
    assert.equal(normalized.detail.cut, 0)
  }
  // Same project library input the host validates before creating native leases.
  const doc = {
    entities: biomes.items.map(({ key }) => ({ id: key, kind: 'block' })),
    studioRecipes: {
      version: 1,
      items: biomes.items.map(({ key, recipe }) => ({ kind: 'surface', key, data: recipe })),
      links: biomes.items.map(({ key }) => ({ key, target: key, anchor: 'root', loop: false })),
    },
  }
  const parsed = compileLibrary(JSON.parse(JSON.stringify(doc)))
  assert.equal(parsed.bindings.length, biomes.items.length)
  for (const { key, recipe } of biomes.items) assert.deepEqual(parsed.byKey.get(key).plan, surfaceRecipe(recipe))
})

test('all recipes generate unique deterministic color/normal/ORM maps with a bounded existing pool', () => {
  const quality = 1, cost = surfaceBytes(quality)
  const pool = surfacePool({ budgetBytes: cost * biomes.items.length })
  const signatures = new Map(), leases = []
  for (const { key, recipe } of biomes.items) {
    const lease = pool.acquire(recipe, quality)
    leases.push(lease)
    const m = lease.material
    assert.equal(m.map.colorSpace, SRGBColorSpace)
    assert.equal(m.normalMap.colorSpace, NoColorSpace)
    assert.equal(m.roughnessMap.colorSpace, NoColorSpace)
    assert.equal(m.metalnessMap, m.roughnessMap)
    assert.equal(m.transparent, false)
    assert.equal(m.depthWrite, true)
    assert.equal(channelMean(m.metalnessMap, 2), 0)
    assert.ok(m.roughnessMap.image.data.some((v, i) => i % 4 === 1 && v !== 255))
    assert.ok(m.normalMap.image.data.some((v, i) => i % 4 === 0 && v !== 128))
    assert.equal(m.map.image.width, 256)
    assert.equal(m.map.repeat.x, recipe.scale === undefined ? 1 / recipe.detail.meters : recipe.scale / recipe.detail.meters)
    signatures.set(key,signature(m))
    const duplicate = pool.acquire(surfaceRecipe(recipe), quality)
    assert.equal(duplicate.material, m)
    duplicate.release()
  }
  assert.equal(new Set(signatures.values()).size, 5)
  assert.equal(pool.stats.bytes, cost * 5)
  assert.equal(pool.stats.textures, 15)
  assert.throws(() => pool.acquire({ ...biomes.items[0].recipe, seed: 0 }, quality), /Orçamento/)
  for (const lease of leases) lease.release()
  assert.deepEqual(pool.stats, { materials: 0, textures: 0, bytes: 0, budgetBytes: cost * 5 })
  for (const { key, recipe } of biomes.items) {
    const a = pool.acquire(recipe, quality)
    assert.equal(signature(a.material), signatures.get(key), key)
    a.release()
  }
  pool.dispose()
})

test('wet loam is darker and smoother than dry loam, with the same seed and physical tile size', () => {
  const pool = surfacePool()
  const [dry, wet] = biomes.items.slice(0, 2).map(({ recipe }) => pool.acquire(recipe, 1))
  assert.equal(dry.recipe.seed, wet.recipe.seed)
  assert.equal(dry.recipe.detail.meters, wet.recipe.detail.meters)
  for (let c = 0; c < 3; c++)
    assert.ok(channelMean(wet.material.map, c) < channelMean(dry.material.map, c) * 0.85)
  assert.ok(channelMean(wet.material.roughnessMap, 1) < channelMean(dry.material.roughnessMap, 1) * 0.75)
  pool.dispose()
})
