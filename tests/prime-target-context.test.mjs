import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Display } from '@travessia/engine/graphics'

function fixture(kind, face, mip, post) {
  const scene = new T.Scene(), eye = new T.PerspectiveCamera(), rain = new T.Object3D()
  rain.name = 'Rain'; rain.visible = false; scene.add(rain)
  const output = kind === 'canvas' ? null : kind === 'cube' ? new T.WebGLCubeRenderTarget(256) :
    kind === 'array' ? new T.WebGLArrayRenderTarget(256, 256, 8) : new T.WebGLRenderTarget(256, 256)
  const canvasViewport = new T.Vector4(1, 2, 800, 450), canvasScissor = new T.Vector4(4, 5, 600, 400)
  let canvasScissorTest = false
  if (output) {
    output.viewport.set(4, 6, 120, 118)
    output.scissor.set(9, 11, 100, 90)
    output.scissorTest = true
  }
  let target = output, activeFace = face, activeMip = mip
  const viewport = (output?.viewport ?? canvasViewport).clone(), scissor = (output?.scissor ?? canvasScissor).clone()
  let scissorTest = output?.scissorTest ?? canvasScissorTest, temp = null, disposed = 0, failure
  const state = () => ({ target, face: activeFace, mip: activeMip, viewport: viewport.toArray(), scissor: scissor.toArray(), scissorTest })
  const initial = state(), configured = [canvasViewport.toArray(), canvasScissor.toArray(), canvasScissorTest]
  const bindings = [], draws = [], clears = [], compiles = [], error = new Error('prewarm failure')
  const gl = {
    getRenderTarget: () => target, getActiveCubeFace: () => activeFace, getActiveMipmapLevel: () => activeMip,
    setRenderTarget(value, layer = 0, level = 0) {
      target = value; activeFace = layer; activeMip = level
      viewport.copy(value?.viewport ?? canvasViewport)
      scissor.copy(value?.scissor ?? canvasScissor)
      scissorTest = value?.scissorTest ?? canvasScissorTest
      bindings.push(state())
      if (!temp && value && value !== output) {
        temp = value
        assert.ok(temp.isWebGLRenderTarget)
        assert.equal(temp.width, 64); assert.equal(temp.height, 36)
        assert.equal(temp.texture.type, post ? T.HalfFloatType : T.UnsignedByteType)
        temp.addEventListener('dispose', () => disposed++)
      }
    },
    getViewport: v => v.copy(canvasViewport), getScissor: s => s.copy(canvasScissor), getScissorTest: () => canvasScissorTest,
    setViewport(...args) {
      if (args[0].isVector4) canvasViewport.copy(args[0]); else canvasViewport.set(...args)
      viewport.copy(canvasViewport)
    },
    setScissor(...args) {
      if (args[0].isVector4) canvasScissor.copy(args[0]); else canvasScissor.set(...args)
      scissor.copy(canvasScissor)
    },
    setScissorTest(value) { canvasScissorTest = scissorTest = value },
    clear() { clears.push(state()) },
    compile(s, c) {
      assert.equal(s, scene); assert.equal(c, eye); assert.equal(rain.visible, true)
      assert.equal(target, null)
      compiles.push(state())
      if (failure === 'compile') throw error
    },
    render(s, c) {
      assert.equal(s, scene); assert.equal(c, eye); assert.equal(rain.visible, true)
      const name = target === null ? 'direct-tile' : 'offscreen'
      draws.push({ name, state: state() })
      if (name === 'offscreen') {
        assert.equal(target, temp)
        assert.equal(activeFace, 0); assert.equal(activeMip, 0)
      } else {
        assert.deepEqual(viewport.toArray(), [0, 0, 64, 36])
        assert.deepEqual(scissor.toArray(), [0, 0, 64, 36])
        assert.equal(scissorTest, true)
      }
      if (failure === name) throw error
    },
  }
  return {
    initial, bindings, draws, clears, compiles, error,
    prime() { Display.prototype.prime.call({ gl, post, quality: 1 }, scene, eye) },
    fail(stage) { failure = stage },
    verify() {
      assert.deepEqual(state(), initial, 'complete caller target attachment and target-defined viewport/scissor')
      assert.deepEqual([canvasViewport.toArray(), canvasScissor.toArray(), canvasScissorTest], configured)
      assert.equal(rain.visible, false)
      assert.equal(scene.matrixWorldAutoUpdate, true)
      assert.equal(disposed, 1, 'temporary target released once')
      assert.ok(temp !== output)
    },
    close() { output?.dispose() },
  }
}
for (const [kind, face, mip] of [
  ['canvas', 0, 0], ['2d', 0, 0], ['2d', 0, 2], ['cube', 4, 0], ['cube', 3, 2], ['array', 5, 0],
]) for (const post of [false, true]) {
  const label = (post ? 'HDR ' : 'direct ') + kind + ' ' + face + '/' + mip
  test('native prime restores ' + label + ' with original preparation work', () => {
    const f = fixture(kind, face, mip, post)
    try {
      f.prime()
      console.log('Prime attachment', label, 'restored', [f.bindings.at(-1).face, f.bindings.at(-1).mip],
        'binds', f.bindings.length, 'draws', f.draws.length, 'compile', f.compiles.length)
      f.verify()
      assert.equal(f.bindings.length, post ? 2 : 3)
      assert.deepEqual(f.draws.map(d => d.name), post ? ['offscreen'] : ['offscreen', 'direct-tile'])
      assert.equal(f.compiles.length, post ? 0 : 1)
      assert.equal(f.clears.length, post ? 1 : 3)
      if (!post) assert.deepEqual(f.clears.at(-1).scissor, [0, 0, 64, 36])
    } finally { f.close() }
  })
  test('native prime offscreen failure restores ' + label, () => {
    const f = fixture(kind, face, mip, post)
    try {
      f.fail('offscreen')
      assert.throws(f.prime, e => e === f.error)
      f.verify()
      assert.equal(f.bindings.length, 2)
      assert.equal(f.draws.length, 1)
      assert.equal(f.compiles.length, 0)
    } finally { f.close() }
  })
  if (!post) for (const stage of ['compile', 'direct-tile']) test('native prime ' + stage + ' failure restores ' + label, () => {
    const f = fixture(kind, face, mip, post)
    try {
      f.fail(stage)
      assert.throws(f.prime, e => e === f.error)
      f.verify()
      assert.equal(f.bindings.length, 3)
      assert.equal(f.compiles.length, 1)
      assert.equal(f.draws.length, stage === 'compile' ? 1 : 2)
      if (stage === 'direct-tile') assert.deepEqual(f.clears.at(-1).scissor, [0, 0, 64, 36])
    } finally { f.close() }
  })
}
