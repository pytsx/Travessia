import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { compileSet, previewPool } from '../tools/vfx-lab/preview.js'
import { dustSet } from '../tools/vfx-lab/dust.js'
test('public preview replay, JSON round trip, pause, idempotent disposal', () => {
  const doc = dustSet(true),
    plan = compileSet(JSON.parse(JSON.stringify(doc))).dust
  const scene = new Scene(),
    pool = previewPool(scene)
  const repeat = () =>
    pool.dispatch({
      type: 'seek',
      tick: 25,
      replay(i, fx) {
        if (i === 1) pool.dispatch({ type: 'play', plan })
        fx.update(1 / 60)
      },
    })
  repeat()
  const first = { ...pool.fx.stats }
  assert.ok(first.particles > 0)
  pool.dispatch({ type: 'pause' })
  pool.fx.update(0.5)
  assert.deepEqual(pool.fx.stats, first)
  repeat()
  assert.deepEqual(pool.fx.stats, first)
  assert.throws(() => pool.dispatch({ type: 'damage' }))
  assert.throws(() => compileSet({ ...doc, script: 'x' }))
  assert.throws(() => compileSet({ ...doc, recipes: { dust: { ...doc.recipes.dust, version: 7 } } }))
  pool.dispatch({ type: 'dispose' })
  pool.dispatch({ type: 'dispose' })
  assert.equal(scene.children.length, 0)
})
