import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, spatialAudio, footsteps } from '@travessia/engine'
import { brushTransform, wetFinish, surfaceEffects } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
test('Superfícies molham, secam e não acumulam escurecimento', () => {
  const mat = new T.MeshPhongMaterial({ color: 0xababab }),
    dry = mat.color.clone(),
    finish = wetFinish(mat, mat)
  const e = environment(),
    at = { x: 0, z: 0 }
  assert.equal(e.sampleSurface(at), 'soil')
  e.update(4, 1)
  finish(e.wet)
  assert.equal(e.react({ type: 'step', at }), 'mud')
  assert.notDeepEqual(footsteps.mud, footsteps.stone)
  assert.ok(mat.color.r < dry.r)
  e.update(10)
  finish(e.wet)
  finish(0)
  assert.equal(e.sampleSurface(at), 'soil')
  assert.ok(mat.color.equals(dry))
})
test('Marcas em anel, duas chamadas de desenho no máximo e expiração sem salvar partículas', () => {
  const scene = new T.Scene(),
    draw = surfaceEffects(scene, () => 0),
    e = environment()
  for (let i = 0; i < 10000; i++) e.react({ type: i % 2 ? 'step' : 'splash', at: { x: i, z: 0 } })
  draw(e)
  assert.equal(e.effects.length, 48)
  assert.deepEqual(
    scene.children.map((m) => m.count),
    [48, 144],
  )
  assert.deepEqual(e.snapshot(), { objects: [] })
  e.update(20)
  draw(e)
  assert.ok(scene.children.every((m) => !m.visible))
  assert.throws(() => environment({ capacity: 257 }))
  assert.equal(spatialAudio(null), null)
})
test('Chuva apaga o fogo, limites de objetos e propriedade por mundo', () => {
  const e = environment(),
    o = e.register('wood', { x: 1, z: 1 })
  assert.equal(environment().react({ type: 'hit', object: o }), false)
  e.react({ type: 'ignite', object: o })
  e.update(1, 1)
  assert.equal(o.heat, 0)
  assert.equal(o.strength, 2)
  for (let i = 0; i < 63; i++) e.register(i, o)
  assert.throws(() => e.register(64, o))
})
test('Folhagem só dobra perto do jogador, mantendo a raiz e a matriz original', () => {
  const bend = brushTransform(),
    m = new T.Matrix4().makeTranslation(1, 2, 3)
  assert.equal(bend(m, { x: 4, z: 3, y: 0 }), m)
  assert.equal(bend(m, { x: 1.3, z: 3, y: 1 }), m)
  const pose = bend(m, { x: 1.3, z: 3, y: 0 })
  assert.ok(pose.elements[4] < 0)
  assert.deepEqual(pose.elements.slice(12), m.elements.slice(12))
  assert.equal(m.elements[4], 0)
})
