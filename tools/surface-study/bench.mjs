import { surfaceBytes, surfacePool } from '@travessia/engine/pbr-surfaces'
import assert from 'node:assert/strict'
import recipes from './recipes.json' with { type: 'json' }
import { mkdirSync, writeFileSync } from 'node:fs'
const rows = []
const percentile = (arr, p) => +arr.toSorted((a, b) => a - b)[Math.ceil(p * arr.length) - 1].toFixed(5)
for (const quality of [0, 1, 2]) {
  const bytes = surfaceBytes(quality),
    pool = surfacePool({ budgetBytes: 2 * bytes })
  const times = [],
    hits = [],
    samples = []
  let previous,
    disposed = 0
  for (const name of ['rock', 'ashlar', 'oak', 'iron']) {
    pool.acquire(recipes[name], quality).release()
    for (const seed of [0, 78145, 232, 234890, 4294967295]) {
      const recipe = { ...recipes[name], seed }
      const start = performance.now()
      const next = pool.acquire(recipe, quality)
      const ms = performance.now() - start
      times.push(ms)
      const m = next.material
      for (const obj of [m, m.map, m.normalMap, m.roughnessMap])
        obj.addEventListener('dispose', () => disposed++)
      const hot = performance.now()
      for (let i = 0; i < 100; i++) {
        const lease = pool.acquire(recipe, quality)
        assert.equal(m, lease.material)
        lease.release()
      }
      hits.push((performance.now() - hot) / 100)
      if (previous) {
        assert.equal(pool.stats.bytes, 2 * bytes)
        assert.throws(() => pool.acquire({ ...recipe, seed: 1000 }, quality), RangeError)
        previous.release()
      }
      assert.equal(pool.stats.bytes, bytes)
      previous = next
      samples.push({ name, seed, ms: +ms.toFixed(3) })
    }
  }
  previous.release()
  assert.equal(disposed, 4 * times.length)
  assert.equal(pool.stats.bytes, 0)
  pool.dispose()
  const row = {
    quality,
    side: 128 << quality,
    bytes,
    peak: bytes * 2,
    disposed,
    final: pool.stats.bytes,
    coldP50ms: percentile(times, 0.5),
    coldP95ms: percentile(times, 0.95),
    hitP50ms: percentile(hits, 0.5),
    hitP95ms: percentile(hits, 0.95),
  }
  console.log(row)
  rows.push({ ...row, samples })
}
mkdirSync('dist', { recursive: true })
writeFileSync('dist/pbr-generation.json', JSON.stringify(rows, null, 2))
