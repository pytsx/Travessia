import { createWorld, fixedStep } from '@travessia/engine'
import { attributeSession, attributeLimits } from '@travessia/engine/attributes'
import station from '../../engine/examples/attributes/station.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { cpus } from 'node:os'

assert.ok(global.gc, 'Run node --expose-gc tools/attributes/benchmark.mjs')
const recipe = structuredClone(station)
for (const e of recipe.effects) {
  e.duration = 3600
  if (e.interval) e.interval = 60
}
function memory() {
  global.gc()
  const { heapUsed, rss } = process.memoryUsage()
  return { heapUsed, rss }
}
const percentile = (a, p) => a.slice().sort((l, r) => l - r)[Math.ceil(a.length * p) - 1]
const stats = (a) => ({ p50: percentile(a, 0.5), p95: percentile(a, 0.95) })
function measure(count) {
  const n = 3000,
    cpu = new Float64Array(n),
    wall = new Float64Array(n)
  const before = memory()
  const s = attributeSession(recipe, { session: 'bench', authorize: () => true })
  const ids = Array.from({ length: count }, (_, i) => 'unit' + i)
  const w = createWorld([
    s,
    {
      step() {
        for (const key of ids) s.inspect(key)
      },
    },
  ])
  for (let i = 0; i < count; i++) {
    const target = 'unit' + i
    s.register(target)
    for (const { id: effect } of recipe.effects) {
      const result = s.request({
        session: 'bench',
        origin: 'host',
        source: target,
        target,
        kind: 'apply',
        operation: target + ':' + effect,
        effect,
      })
      assert.equal(result.status, 'accepted')
    }
  }
  for (let i = 0; i < 300; i++) w.step(fixedStep)
  const warm = memory()
  for (let i = 0; i < n; i++) {
    const start = process.cpuUsage(),
      time = performance.now()
    w.step(fixedStep)
    wall[i] = Math.round((performance.now() - time) * 1000 * 100) / 100
    const d = process.cpuUsage(start)
    cpu[i] = d.user + d.system
  }
  const active = s.stats(),
    end = memory()
  assert.equal(active.active, count * 3)
  for (let i = 0; i < count; i++) s.discard('unit' + i)
  assert.equal(s.stats().active, 0)
  w.dispose()
  const released = memory()
  assert.equal(
    s.stats().entities + s.stats().operations + s.stats().history + s.stats().retired + s.stats().holds,
    0,
  )
  return {
    count,
    active,
    processCpuUs: stats(cpu),
    wallUs: stats(wall),
    pulseCpuUs: stats(cpu.filter((_, i) => (i + 1) % 60 === 0)),
    memoryBytes: { before, warm, end, released },
    after: s.stats(),
  }
}
measure(1)
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      model: cpus()[0].model,
      steps: 3000,
      warmup: 300,
      limits: attributeLimits,
      runs: [1, 10, 50].map(measure),
    },
    null,
    2,
  ),
)
