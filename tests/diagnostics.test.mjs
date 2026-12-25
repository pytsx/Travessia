import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recorder } from '../engine/src/diagnostics.js'
test('Intervalo pertence ao quadro anterior e marcações repetidas se acumulam', () => {
  let t = 0
  const m = recorder(() => t, 2)
  m.reset('teste')
  m.begin(0, true, 0)
  t = 10
  m.mark('IA')
  t = 42
  m.mark('IA')
  m.event('onda', 3)
  m.end()
  m.begin(50, true, 50)
  t = 55
  m.end()
  m.begin(3050, false, 3050)
  const r = m.report()
  assert.equal(r.frames, 2)
  assert.equal(r.stalls[0].systemsMs.IA, 42)
  assert.equal(r.stalls[0].events.onda, 3)
  assert.equal(r.stalls[0].largest, 'IA')
  assert.equal(r.worst.unattributedMs, 2995)
  assert.equal(r.worst.largest, 'sem atribuição')
  t = 8000
  m.begin(t, true, t)
  m.end()
  m.begin(8040, false, 8040)
  assert.equal(m.report().dropped, 1)
  assert.deepEqual(
    m.report().stalls.map((s) => s.ms),
    [3000, 40],
  )
  m.reset()
  assert.equal(m.report().frames, 0)
  assert.equal(m.report().game, 'teste')
})
