import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { daylight, atmosphereDome, waterSurface, Display, dispose } from '@travessia/engine/graphics'

function fixture(kind, face, mip, withMirror = false) {
  const scene = new T.Scene(), clouds = withMirror ? new T.Data3DTexture() : null
  const dome = clouds ? atmosphereDome(scene, { clouds, starDir: [-.3, .5, -1] }) : null
  const sky = dome?.uniforms ?? { starDir: { value: new T.Vector3(-.3, .5, -1).normalize() }, rain: { value: 0 } }
  const rig = daylight(scene, { sky, quality: 1, incrementalShadows: true })
  const original = new T.MeshPhongMaterial(), cube = new T.Mesh(new T.BoxGeometry(), original)
  cube.castShadow = cube.receiveShadow = true
  cube.layers.enable(2)
  const layers = cube.layers.mask
  scene.add(cube)
  const cam = new T.PerspectiveCamera(65, 16 / 9, .045, 300)
  cam.position.set(0, 4, 5); cam.lookAt(0, 0, -4)
  let water, ripples
  if (withMirror) {
    const geometry = new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2)
    geometry.setAttribute('depth', new T.Float32BufferAttribute([1, 1, 1, 1], 1))
    ripples = new T.Texture()
    water = waterSurface(scene, { geometry, sky, ripples, plane: new T.Plane(new T.Vector3(0, 1, 0), 0) })
  }
  const output = kind === 'canvas' ? null : kind === 'cube' ? new T.WebGLCubeRenderTarget(256) :
    kind === 'array' ? new T.WebGLArrayRenderTarget(256, 256, 8) : new T.WebGLRenderTarget(256, 256)
  const canvasViewport = new T.Vector4(0, 0, 1280, 720), canvasScissor = new T.Vector4(10, 11, 1200, 700)
  if (output) {
    output.viewport.set(4, 6, 120, 118)
    output.scissor.set(9, 11, 100, 90)
    output.scissorTest = true
  }
  let target = output, activeFace = face, activeMip = mip, failure
  const viewport = (output?.viewport ?? canvasViewport).clone(), scissor = (output?.scissor ?? canvasScissor).clone()
  let scissorTest = output?.scissorTest ?? true, color = new T.Color(0x123456), alpha = .75
  const state = () => ({ target, face: activeFace, mip: activeMip, viewport: viewport.toArray(), scissor: scissor.toArray(), scissorTest })
  const expected = state(), bindings = [], draws = [], clears = [], error = new Error('native daylight draw failed')
  const gl = {
    domElement: { width: 1280, height: 720 }, shadowMap: { autoUpdate: true }, xr: { enabled: false },
    state: { buffers: { depth: { setMask() {} } } },
    getRenderTarget: () => target, getActiveCubeFace: () => activeFace, getActiveMipmapLevel: () => activeMip,
    setRenderTarget(value, layer = 0, level = 0) {
      target = value; activeFace = layer; activeMip = level
      viewport.copy(value?.viewport ?? canvasViewport)
      scissor.copy(value?.scissor ?? canvasScissor)
      scissorTest = value?.scissorTest ?? true
      bindings.push(state())
    },
    clear() { clears.push(state()) },
    getClearAlpha: () => alpha, getClearColor: c => c.copy(color),
    setClearColor(c, a) { color.set(c); alpha = a },
    render(root, camera) {
      const name = target === rig.map ? 'depth' : target === rig.fog ? 'fog' : target === output ? 'world' : 'mirror'
      draws.push({ name, state: state() })
      if (name === 'depth') assert.ok(cube.material.isMeshDepthMaterial)
      if (name === 'world') assert.ok(cube.material === original)
      if (name === failure) throw error
    },
  }
  return {
    rig, water, bindings, draws, clears, error, expected,
    draw(t) { rig.update(t); Display.prototype.present.call({ gl, cam, quality: 1 }, scene) },
    verify() {
      assert.deepEqual(state(), expected, 'complete original native target attachment')
      assert.equal(cube.layers.mask, layers)
      assert.ok(cube.material === original)
      assert.equal(scene.matrixWorldAutoUpdate, true)
      assert.equal(gl.shadowMap.autoUpdate, true)
      assert.equal(gl.xr.enabled, false)
      assert.equal(color.getHex(), 0x123456); assert.equal(alpha, .75)
    },
    fail(name) { failure = name }, retry() { failure = undefined },
    close() { water?.dispose(); dispose(scene); clouds?.dispose(); ripples?.dispose(); output?.dispose() },
  }
}

for (const [kind, face, mip] of [
  ['canvas', 0, 0], ['2d', 0, 0], ['2d', 0, 2], ['cube', 4, 0], ['cube', 3, 2], ['array', 5, 0],
]) {
  const name = kind + ' ' + face + '/' + mip
  test('native daylight and world render preserve ' + name + ' with unchanged shadow/fog cadence', () => {
    const f = fixture(kind, face, mip)
    try {
      f.draw(0)
      console.log('Native light attachment', name, 'world', [f.draws.at(-1).state.face, f.draws.at(-1).state.mip],
        'draws', f.draws.map(d => d.name), 'binds', f.bindings.length)
      f.verify()
      assert.deepEqual(f.draws.map(d => d.name), ['depth', 'fog', 'world'])
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.deepEqual(f.clears.at(-1), f.expected)
      assert.equal(f.bindings.length, 3)
      assert.equal(f.rig.captures, 1)
      // On a stationary cached frame there is no depth or fog work.
      f.draw(.001)
      f.verify()
      assert.deepEqual(f.draws.map(d => d.name), ['depth', 'fog', 'world', 'world'])
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.equal(f.rig.captures, 1)
      assert.equal(f.bindings.length, 4)
    } finally { f.close() }
  })
  for (const stage of ['depth', 'fog']) test('failed native ' + stage + ' restores ' + name + ' and can retry', () => {
    const f = fixture(kind, face, mip)
    try {
      f.fail(stage)
      assert.throws(() => f.draw(0), error => error === f.error)
      f.verify()
      assert.equal(f.draws.some(d => d.name === 'world'), false)
      assert.equal(f.bindings.length, stage === 'depth' ? 2 : 3)
      f.retry(); f.draw(.001); f.verify()
      assert.deepEqual(f.draws.slice(-3).map(d => d.name), ['depth', 'fog', 'world'])
      assert.deepEqual(f.draws.at(-1).state, f.expected)
      assert.equal(f.bindings.length, stage === 'depth' ? 5 : 6)
    } finally { f.close() }
  })
}
test('combined native daylight and planar reflection preserve the same external cube face and mip through main draw', () => {
  const f = fixture('cube', 4, 2, true)
  try {
    f.draw(0); f.verify()
    assert.deepEqual(f.draws.map(d => d.name), ['depth', 'fog', 'mirror', 'world'])
    assert.deepEqual(f.draws.at(-1).state, f.expected)
    assert.equal(f.bindings.length, 5)
    assert.equal(f.water.mesh.userData.captures, 1)
    assert.equal(f.water.mesh.material.uniforms.mirrorActive.value, 1)
  } finally { f.close() }
})
