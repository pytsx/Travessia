import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { surfacePool, surfaceRecipe, surfaceBytes, surfacePresets } from '@travessia/engine/pbr-surfaces'
import { SRGBColorSpace, NoColorSpace } from '@travessia/engine/three'
const maps = (m) => [m.map, m.normalMap, m.roughnessMap]
const sig = (lease) => {
  const hash = createHash('sha256')
  for (const t of maps(lease.material)) hash.update(t.image.data)
  return hash.digest('hex')
}
const rock = { version: 1, preset: 'stone', seed: 823, detail: { version: 1, meters: 4, direction: 31 } }
test('legacy normalized JSON and bytes match main ae049e7 for every preset', () => {
  const h = createHash('sha256'),
    pool = surfacePool()
  for (const preset of Object.keys(surfacePresets)) {
    const a = pool.acquire({ version: 1, preset, seed: 823 }, 0)
    h.update(JSON.stringify(a.recipe))
    for (const t of maps(a.material)) h.update(t.image.data)
    a.release()
  }
  assert.equal(h.digest('hex'), 'e3930bce5c082e3a9752dff965e55b160fe4220a6cff5bf36e8f00875dd8b040')
})
test('detail v1 validates, freezes and preserves calibrated UV transforms on each map', () => {
  for (const detail of [
    null,
    [],
    {},
    { version: 2 },
    ...[
      { meters: 0 },
      { direction: -361 },
      { macro: NaN },
      { contrast: 3 },
      { chips: -0.1 },
      { stains: null },
      { cut: 2 },
      { metal: 1 },
    ].map((v) => ({ version: 1, ...v })),
  ])
    assert.throws(() => surfaceRecipe({ ...rock, detail }), RangeError)
  const r = surfaceRecipe(rock)
  assert.ok(Object.isFrozen(r.detail))
  assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(r))), r)
  const pool = surfacePool(),
    m = pool.acquire(r, 0).material
  assert.equal(m.map.colorSpace, SRGBColorSpace)
  assert.equal(m.normalMap.colorSpace, NoColorSpace)
  assert.equal(m.metalnessMap.colorSpace, NoColorSpace)
  assert.equal(m.roughnessMap, m.metalnessMap)
  for (const t of maps(m)) {
    assert.equal(t.rotation, (31 * Math.PI) / 180)
    assert.equal(t.repeat.x, 0.25)
    assert.equal(t.repeat.y, 0.25)
  }
  pool.dispose()
})
test('deterministic fields, independent seeds, periodic borders and blend endpoints', () => {
  const pool = surfacePool()
  for (const preset of ['stone', 'wood', 'metal', 'brick', 'ceramic', 'fabric', 'glass']) {
    const r = { ...rock, preset }
    const a = pool.acquire(r, 0),
      base = sig(a)
    for (const t of maps(a.material)) {
      const { data, width: n } = t.image
      let across = 0,
        interior = 0
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          for (const j of [((x + 1) % n) + y * n, x + ((y + 1) % n) * n]) {
            const i = x + y * n
            for (let c = 0; c < 3; c++) {
              const delta = Math.abs(data[i * 4 + c] - data[j * 4 + c])
              if (j < i) across += delta
              else interior += delta
            }
          }
        }
      assert.ok(across * (n - 1) < interior * 5 + 1, preset)
    }
    a.release()
    assert.equal(sig(pool.acquire(r, 0)), base)
    assert.notEqual(sig(pool.acquire({ ...r, seed: 824 }, 0)), base)
    assert.equal(sig(pool.acquire({ ...r, preset: 'wood', blend: preset, amount: 1 }, 0)), base)
  }
  pool.dispose()
})
test('oxide occupies rough dielectric regions and follows the same marks as base color', () => {
  const pool = surfacePool()
  const r = { ...rock, preset: 'metal', metalness: 1, roughness: 0.28 }
  const a = pool.acquire(r, 0).material,
    b = pool.acquire({ ...r, detail: { ...r.detail, oxidation: 0.5 } }, 0).material
  const packed = b.roughnessMap.image.data
  let rust = 0,
    metal = 0
  for (let k = 0; k < packed.length; k += 4) {
    if (packed[k + 2] < 15) {
      rust++
      assert.ok(packed[k + 1] > 170)
      assert.ok(b.map.image.data[k] > b.map.image.data[k + 2])
    } else if (packed[k + 2] === 255) metal++
  }
  assert.ok(rust > 500 && metal > 500)
  assert.notDeepEqual(a.normalMap.image.data, b.normalMap.image.data)
  pool.dispose()
})
test('headroom for replacement, no partial admission, dispose once on last owner', () => {
  const cost = surfaceBytes(0),
    pool = surfacePool({ budgetBytes: 2 * cost })
  const old = pool.acquire(rock, 0),
    shared = pool.acquire(surfaceRecipe(rock), 0)
  const next = pool.acquire({ ...rock, seed: 0 }, 0)
  const events = []
  for (const o of [old.material, ...maps(old.material)])
    o.addEventListener('dispose', () => events.push(o))
  assert.throws(() => pool.acquire({ ...rock, seed: 1 }, 0), RangeError)
  assert.equal(pool.stats.bytes, 2 * cost)
  old.release()
  assert.equal(events.length, 0)
  shared.release()
  shared.release()
  assert.equal(events.length, 4)
  assert.equal(new Set(events).size, 4)
  assert.equal(pool.stats.bytes, cost)
  pool.dispose()
  next.release()
  assert.equal(pool.stats.bytes, 0)
})
