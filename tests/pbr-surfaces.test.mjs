import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { surfacePool, surfaceBytes, surfacePresets, surfaceRecipe } from '@travessia/engine/pbr-surfaces'

const wood = { version: 1, preset: 'wood', seed: 42 }
const bytes = (lease) =>
  [lease.material.map, lease.material.normalMap, lease.material.roughnessMap].map(
    (map) => map.image.data,
  )
test('PBR v1 · reject unsupported, ambiguous or unbounded inputs before allocation', () => {
  const pool = surfacePool()
  for (const bad of [
    null,
    {},
    [],
    ...[
      { version: 2 },
      { preset: 'constructor' },
      { preset: '__proto__' },
      { preset: ['wood'] },
      { blend: '' },
      { blend: false },
      { amount: 0.1 },
      { blend: 'stone', amount: 2 },
      { seed: 1.2 },
      { seed: -1 },
      { seed: 2 ** 32 },
      { color: '#fed' },
      { accent: '#ffeeaa00' },
      { scale: 0 },
      { scale: 17 },
      { metalness: 1.1 },
      { normal: -1 },
      { normal: Infinity },
      { opacity: 0 },
      { dirt: '0' },
      { wear: null },
      { variation: NaN },
      { relief: 2 },
      { roughness: -0.2 },
      { fragmentShader: 'x' },
    ].map((d) => ({ ...wood, ...d })),
  ])
    assert.throws(() => pool.acquire(bad), RangeError)
  for (const q of [-1, 3, 0.5, '1', NaN]) assert.throws(() => pool.acquire(wood, q), RangeError)
  assert.equal(pool.stats.bytes, 0)
  assert.throws(() => surfacePool({ budgetBytes: -1 }), RangeError)
  pool.dispose()
})

test('PBR · ten distinct repeatable fields, color space and packed response', () => {
  const pool = surfacePool()
  const ids = Object.keys(surfacePresets)
  assert.equal(ids.length, 10)
  const keys = new Set()
  for (const preset of ids) {
    const spec = { ...wood, preset }
    const first = pool.acquire(spec, 0),
      m = first.material
    const maps = bytes(first)
    assert.ok(m.isMeshStandardMaterial)
    assert.equal(m.map.colorSpace, T.SRGBColorSpace)
    assert.equal(m.normalMap.colorSpace, T.NoColorSpace)
    assert.equal(m.metalnessMap, m.roughnessMap)
    assert.equal(m.metalnessMap.colorSpace, T.NoColorSpace)
    assert.equal(m.transparent, preset === 'glass')
    assert.equal(m.depthWrite, preset !== 'glass')
    assert.equal(m.map.wrapS, T.RepeatWrapping)
    assert.ok(m.map.generateMipmaps)
    keys.add(maps[0].slice(0, 128).join())
    first.release()
    const second = pool.acquire(JSON.parse(JSON.stringify(first.recipe)), 0)
    assert.deepEqual(bytes(second), maps)
    const varied = pool.acquire({ ...spec, seed: 43 }, 0)
    assert.notDeepEqual(bytes(varied)[0], maps[0])
    varied.release()
    second.release()
  }
  assert.equal(keys.size, 10)
  assert.equal(pool.stats.materials, 0)
  pool.dispose()
})

test('PBR · blend endpoints, explicit overrides, relief, scale and JSON round trip', () => {
  const pool = surfacePool()
  const base = { ...wood, blend: 'metal' }
  const half = surfaceRecipe({
    ...base,
    color: '#DeCaFe',
    normal: 1.4,
    scale: 3,
    relief: 0,
    amount: 0.5,
  })
  assert.ok(Object.isFrozen(half))
  assert.equal(half.color, '#decafe')
  assert.equal(half.metalness, 0.47)
  assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(half))), half)
  const mat = pool.acquire(half, 0).material
  assert.deepEqual(mat.normalScale.toArray(), [1.4, 1.4])
  for (const map of [mat.map, mat.normalMap, mat.roughnessMap])
    assert.deepEqual(map.repeat.toArray(), [3, 3])
  const normal = mat.normalMap.image.data
  for (let i = 0; i < normal.length; i += 4)
    assert.ok(normal[i] === 128 && normal[i + 1] === 128 && normal[i + 2] === 255)
  for (const [amount, preset] of [
    [0, 'wood'],
    [1, 'metal'],
  ]) {
    assert.deepEqual(
      bytes(pool.acquire({ ...base, amount }, 0)),
      bytes(pool.acquire({ ...wood, preset }, 0)),
    )
  }
  const pristine = pool.acquire(wood, 0)
  for (const delta of [{ wear: 0.6 }, { dirt: 0.6 }, { variation: 0.1 }]) {
    const edited = pool.acquire({ ...wood, ...delta }, 0)
    assert.notDeepEqual(bytes(pristine)[0], bytes(edited)[0])
    assert.notDeepEqual(bytes(pristine)[2], bytes(edited)[2])
  }
  pool.dispose()
})

test('PBR · profiles preserve identity and include all mip levels in admission', () => {
  const pool = surfacePool()
  let mean
  for (const q of [0, 1, 2]) {
    const lease = pool.acquire(wood, q)
    assert.equal(lease.material.map.image.width, 128 << q)
    assert.equal(pool.stats.bytes, [262140, 1048572, 4194300][q])
    const [color, normal] = bytes(lease)
    const average = (color.reduce((s, x, i) => (i % 4 === 0 ? s + x : s), 0) * 4) / color.length
    mean ??= average
    assert.ok(Math.abs(average - mean) < 2)
    for (let i = 0; i < normal.length; i += 68) {
      const len = Math.hypot(normal[i] - 127.5, normal[i + 1] - 127.5, normal[i + 2] - 127.5)
      assert.ok(Math.abs(len - 127.5) < 1 && normal[i + 2] > 127)
    }
    lease.release()
  }
  pool.dispose()
})

test('PBR · shared leases, hard byte ceiling and one disposal per owned GPU resource', () => {
  const pool = surfacePool({ budgetBytes: surfaceBytes(0) })
  const a = pool.acquire(wood, 0),
    b = pool.acquire(surfaceRecipe(wood), 0)
  const m = a.material,
    events = []
  for (const resource of [m, m.map, m.roughnessMap, m.normalMap])
    resource.addEventListener('dispose', () => events.push(resource))
  assert.equal(m, b.material)
  assert.equal(pool.stats.textures, 3)
  assert.throws(() => pool.acquire({ ...wood, dirt: 1 }, 0), RangeError)
  a.release()
  a.release()
  assert.equal(events.length, 0)
  b.release()
  assert.equal(new Set(events).size, 4)
  assert.equal(pool.stats.bytes, 0)
  const next = pool.acquire(wood, 0)
  assert.notEqual(m, next.material)
  pool.dispose()
  pool.dispose()
  next.release()
  assert.equal(events.length, 4)
  assert.equal(pool.stats.textures, 0)
  assert.throws(() => pool.acquire(wood, 0))
})
