import test from 'node:test'
import assert from 'node:assert/strict'
import {generatedCast} from '../engine/src/body-cast.js'
import { gzipSync } from 'node:zlib'
import { optimizeBody } from '../tools/optimize-actors.mjs'

// Compare the multiset of oriented faces, including all joint influences.
function faces(body) {
  const vertices = []
  for (let i = 0; i < body.points.length / 3; i++)
    vertices.push(
      JSON.stringify([
        ...body.points.slice(i * 3, i * 3 + 3),
        ...body.normals.slice(i * 3, i * 3 + 3),
        ...body.joints.slice(i * 4, i * 4 + 4),
        ...body.weights.slice(i * 4, i * 4 + 4),
      ]),
    )
  const result = []
  for (let i = 0; i < body.indices.length; i += 3)
    result.push(
      body.indices
        .slice(i, i + 3)
        .map((id) => vertices[id])
        .join('/'),
    )
  return result.sort()
}

// Deterministic locality proxy, not a hardware performance measurement.
function misses(indices, size) {
  const cache = []
  let count = 0
  for (const id of indices) {
    const slot = cache.indexOf(id)
    if (slot === -1) count++
    else cache.splice(slot, 1)
    cache.unshift(id)
    if (cache.length > size) cache.pop()
  }
  return count
}

for (const name of ['man', 'woman']) {
  test('Meshoptimizer mantém faces, ossos e pesos de ' + name, async () => {
    const skin=(await generatedCast())[name]
    const original=Object.fromEntries(['rig','eyes','brows','headCut','indices','points','weights','joints','normals'].map(key=>[key,ArrayBuffer.isView(skin[key])?Array.from(skin[key]):structuredClone(skin[key])]))
    const raw=gzipSync(JSON.stringify(original),{level:9})
    const optimized = await optimizeBody(original)
    assert.deepEqual(optimized.rig, original.rig)
    assert.equal(optimized.points.length, original.points.length)
    assert.deepEqual(faces(optimized), faces(original))
    for (const size of [16, 32])
      assert.ok(misses(optimized.indices, size) < misses(original.indices, size))
    assert.ok(gzipSync(JSON.stringify(optimized), { level: 9 }).length < raw.length)
    original.indices[0] = original.points.length
    await assert.rejects(optimizeBody(original), /Invalid body mesh/)
  })
}
