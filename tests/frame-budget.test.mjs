import { createLoop } from '../engine/src/runtime.js'
import { instanceStream } from '../engine/src/instances.js'
import * as T from '@travessia/engine/three'

import test from 'node:test'
import assert from 'node:assert/strict'
import { resolution } from '../engine/src/resolution.js'
import { prepare } from '../engine/src/preparation.js'
import { timings, frameBudget } from '../engine/src/performance.js'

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

test('O limite de 30 FPS usa o relógio real e preserva picos depois de 600 quadros', () => {
  const b = frameBudget()
  let run = true
  const frame = createLoop({
    apiVersion: 1,
    prepare: () => run,
    step() {},
    render() {},
    sampleFrame: (now, playing) => (playing ? b.tick(now) : b.suspend()),
  })
  frame(0)
  frame(16)
  frame(50)
  frame(850)
  run = false
  frame(860)
  run = true
  for (let i = 0; i <= 620; i++) frame(3000 + i * 16)
  assert.deepEqual(b.snapshot(), {
    samples: 623,
    late: 2,
    longest: 2,
    worstMs: 800,
    minimumFps: 1.25,
    averageFps: 623000 / (850 + 620 * 16),
  })
  b.reset()
  frame(24000)
  frame(24016)
  assert.equal(b.snapshot().late, 0)
  assert.equal(b.snapshot().minimumFps, 62.5)
  frame.dispose()
})

test('Matrizes estáticas ficam na GPU, poses temporárias voltam ao repouso e faixas se acumulam', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 3)
  const stream = instanceStream(mesh),
    attr = mesh.instanceMatrix
  const a = new T.Matrix4(),
    b = new T.Matrix4().makeTranslation(3, 0, 0),
    c = b.clone()
  const scratch = new T.Matrix4()
  function draw(first, pose = b) {
    mesh.count = 0
    stream.push(first)
    stream.push(b, pose)
    stream.finish()
  }
  draw(a)
  attr.clearUpdateRanges()
  const version = attr.version
  draw(a)
  assert.equal(attr.version, version)
  draw(a, scratch.makeTranslation(7, 0, 0))
  assert.deepEqual(attr.updateRanges, [{ start: 16, count: 16 }])
  draw(a, scratch.makeTranslation(9, 0, 0))
  assert.equal(attr.array[28], 9)
  draw(c)
  assert.equal(attr.array[28], 3)
  assert.deepEqual(attr.updateRanges, [{ start: 0, count: 32 }])
  mesh.count = 0
  stream.finish()
  draw(c)
  assert.equal(attr.version, version + 4)
})
