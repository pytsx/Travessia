import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Display, createCameraOptics, createOpticalTargetResolver } from '@travessia/engine/graphics'

function fixture(kind, face, mip) {
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(70, 16 / 9, .05, 360)
  const output = kind === 'canvas' ? null : kind === 'cube' ? new T.WebGLCubeRenderTarget(256) :
    kind === 'array' ? new T.WebGLArrayRenderTarget(256, 256, 8) : new T.WebGLRenderTarget(256, 256)
  const canvasViewport = new T.Vector4(0, 0, 64, 36), canvasScissor = new T.Vector4(2, 3, 59, 31)
  if (output) {
    output.viewport.set(1, 2, 62, 32)
    output.scissor.set(3, 4, 57, 29)
    output.scissorTest = true
  }
  let current = output, activeFace = face, activeMip = mip, failure, rebindFinish = false
  const viewport = (output?.viewport ?? canvasViewport).clone(), scissor = (output?.scissor ?? canvasScissor).clone()
  let scissorTest = output?.scissorTest ?? true
  const bindings = [], draws = [], temporal = []
  const state = () => ({ target: current, face: activeFace, mip: activeMip, viewport: viewport.toArray(), scissor: scissor.toArray(), scissorTest })
  const expected = state()
  const gl = {
    extensions: { has: e => e === 'EXT_color_buffer_float' },
    domElement: { width: 64, height: 36 },
    clear() {}, getContext: () => ({ depthRange() {} }),
    getRenderTarget: () => current, getActiveCubeFace: () => activeFace, getActiveMipmapLevel: () => activeMip,
    setRenderTarget(target, layer = 0, level = 0) {
      current = target; activeFace = layer; activeMip = level
      viewport.copy(target?.viewport ?? canvasViewport)
      scissor.copy(target?.scissor ?? canvasScissor)
      scissorTest = target?.scissorTest ?? true
      bindings.push(state())
    },
    render(root) {
      const name = root.isScene ? 'world' : root.material.name.split(' · ')[1]
      draws.push({ name, state: state() })
      if (name === 'temporal') {
        const u = root.material.uniforms
        temporal.push({ weight: u.historyWeight.value, reset: u.reset.value, source: u.frame.value, past: u.past.value })
        assert.notEqual(u.past.value, current.texture)
      }
      if (name === failure) {
        // Simulate a callback using the same target identity but a different
        // attachment. The outer HDR pass still owns its original destination.
        if (name === 'finish' && rebindFinish) gl.setRenderTarget(output, 0, 0)
        throw error
      }
    },
  }
  const display = Object.assign(Object.create(Display.prototype), {
    gl, cam, quality: 1, optics: createCameraOptics(), opticalTargetResolver: createOpticalTargetResolver(),
    opticalPrefs: { depthOfField: false, motionBlur: false, reducedMotion: false, paused: false },
    opticalTime: performance.now(),
  })
  display.setPostprocessing(true)
  const error = new Error('simulated render failure')
  return {
    display, bindings, draws, temporal, error,
    verify() { assert.deepEqual(state(), expected, 'native output attachment, viewport and scissor') },
    draw() { display.present(scene) },
    fail(name, rebind = false) { failure = name; rebindFinish = rebind },
    resetFailure() { failure = undefined; rebindFinish = false },
    close() { display.post.dispose(); output?.dispose() },
    expected,
  }
}

const passes = ['world', 'obscurance', 'meter', 'highlight', 'blur', 'blur', 'temporal', 'finish']
for (const [kind, face, mip] of [
  ['canvas', 0, 0], ['2d', 0, 0], ['2d', 0, 2], ['cube', 4, 0], ['cube', 3, 2], ['array', 5, 0],
]) {
  const label = kind + ' ' + face + '/' + mip
  test('native HDR finishes and restores ' + label + ' with unchanged pass count and history', () => {
    const f = fixture(kind, face, mip)
    try {
      f.draw()
      console.log('HDR attachment', label, 'requested', [face, mip], 'drawn', [f.draws.at(-1).state.face, f.draws.at(-1).state.mip],
        'binds', f.bindings.length)
      f.verify()
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.deepEqual(f.draws.map(d => d.name), passes)
      assert.equal(f.bindings.length, 8)
      assert.equal(f.display.post.samples, 1)
      assert.deepEqual([f.temporal[0].weight, f.temporal[0].reset], [0, true])
      f.draw()
      f.verify()
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.equal(f.bindings.length, 16)
      assert.deepEqual(f.draws.map(d => d.name), [...passes, ...passes])
      assert.equal(f.display.post.samples, 2)
      assert.deepEqual([f.temporal[1].weight, f.temporal[1].reset], [.5, false])
    } finally { f.close() }
  })
  test('failed HDR world draw restores ' + label + ' and retries cleanly', () => {
    const f = fixture(kind, face, mip)
    try {
      f.fail('world')
      assert.throws(f.draw, error => error === f.error)
      f.verify()
      assert.equal(f.bindings.length, 2)
      assert.equal(f.draws.length, 1)
      assert.equal(f.display.post.samples, 0)
      f.resetFailure(); f.draw(); f.verify()
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.equal(f.bindings.length, 10)
      assert.equal(f.display.post.samples, 1)
    } finally { f.close() }
  })
  test('failed HDR finish preserves ' + label + ' even after a same-target attachment change', () => {
    const f = fixture(kind, face, mip), changed = face !== 0 || mip !== 0
    try {
      f.fail('finish', changed)
      assert.throws(f.draw, error => error === f.error)
      assert.deepEqual(f.draws.at(-1).state, f.expected, 'finish must actually draw into the original attachment')
      f.verify()
      assert.equal(f.bindings.length, changed ? 10 : 8)
      assert.equal(f.display.post.samples, 0)
      f.resetFailure(); f.draw(); f.verify()
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.equal(f.bindings.length, changed ? 18 : 16)
      assert.equal(f.display.post.samples, 1)
    } finally { f.close() }
  })
}
