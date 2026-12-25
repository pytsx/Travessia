import test from 'node:test'
import assert from 'node:assert/strict'
import { resolution } from '../engine/src/resolution.js'
import { prepare } from '../engine/src/preparation.js'
import { timings } from '../engine/src/performance.js'

test('Amostras preservam picos e descartam apenas o histórico expirado', () => {
  const data = timings(4)
  for (const v of [NaN, 700, 18, 15, 16, 112]) data.add(v)
  assert.deepEqual(data.snapshot(), {
    samples: 4,
    median: 16,
    p95: 112,
    p99: 112,
    max: 112,
    over50: 1,
  })
})
test('Pico isolado não redimensiona. Sobrecarga persistente reage no quinto quadro', () => {
  const adapt = resolution()
  let t = 0
  for (const dt of [0, 115, 16, 270, 34, 34, 34, 34]) assert.equal(adapt((t += dt)), 1)
  assert.equal(adapt((t += 34)), 0.875)
  for (let i = 0; i < 50; i++) adapt((t += 34))
  assert.equal(adapt((t += 34)), 0.75)
  for (let i = 0; i < 500; i++) adapt((t += 16))
  assert.equal(adapt((t += 16)), 1)
})
test('Preparação respeita orçamento e cancelamento entre tarefas', async () => {
  let time = 0
  const controller = new AbortController()
  const done = await prepare(
    Array(7).fill(() => (time += 2)),
    {
      now: () => time,
      signal: controller.signal,
      yieldFrame: () => controller.abort(),
    },
  )
  assert.equal(time, 6)
  assert.equal(done, false)
})
