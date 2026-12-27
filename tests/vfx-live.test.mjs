import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Object3D, Vector3, PerspectiveCamera } from 'three'
import { createVfx, compileVfx, vfxHands } from '@travessia/engine/vfx'
const graph = {
  version: 2,
  id: 'test',
  channels: { charge: { min: 0, max: 1, default: 0 } },
  anchors: [{ id: 'mid', from: 'a', to: 'b' }],
  components: [
    {
      type: 'filament',
      socket: 'a',
      to: 'mid',
      id: 'line',
      steps: 6,
      size: 0.1,
      noise: 0.2,
      bind: [{ field: 'size', input: 'charge', curve: [0.1, 1] }],
    },
  ],
}
test('dual live endpoints, replay, pause, loss, reacquisition and pooled cancellation', () => {
  const scene = new Scene(),
    fx = createVfx(scene),
    sockets = { a: new Object3D(), b: new Vector3(2, 1, 0) },
    values = { charge: 0 }
  const recipe = compileVfx(graph)
  assert.ok(Object.isFrozen(recipe.components[0].bind[0].curve))
  const opts = { sockets, values, event: 'one' }
  const id = fx.play(recipe, opts)
  assert.equal(fx.play(recipe, opts), id)
  const data = () => scene.children.find((m) => m.visible).geometry.attributes.tint.data.array
  fx.update(0.1)
  assert.ok(Math.abs(data()[3] - 0.01) < 1e-6)
  assert.equal(data()[64], 1)
  values.charge = 4
  sockets.b.x = 6
  fx.freeze()
  fx.update(0.1)
  assert.equal(data()[64], 1)
  fx.freeze(false)
  fx.update(0.1)
  assert.equal(data()[64], 3)
  assert.ok(Math.abs(data()[3] - 0.1) < 1e-6)
  assert.equal(fx.stats.clamped, 1)
  sockets.b = null
  fx.update(0.1)
  assert.equal(fx.inspect(id).missing, 'b')
  assert.equal(fx.stats.segments, 0)
  sockets.b = new Vector3(4, 0, 0)
  fx.update(0.1)
  assert.equal(data()[64], 2)
  assert.equal(fx.stop(id), true)
  assert.equal(fx.stop(id), false)
  fx.dispose()
  assert.equal(scene.children.length, 0)
})
test('local socket transform, mesh caps, drops, normals, low cadence and reset', () => {
  const scene = new Scene(),
    fx = createVfx(scene, { instances: 2 }),
    a = new Object3D()
  a.rotation.z = Math.PI / 2
  const recipe = compileVfx({
    version: 2,
    id: 'local',
    anchors: [{ id: 'tip', from: 'a', offset: [1, 0, 0], space: 'local' }],
    components: [
      { id: 'mark', type: 'decal', socket: 'tip', normal: 'n' },
      { id: 'chips', type: 'fragments', burst: 4, life: 0.4 },
    ],
  })
  fx.play(recipe, { sockets: { a, n: new Vector3(0, 0, 1) } })
  fx.update(0.1)
  assert.equal(fx.stats.instances, 2)
  assert.equal(fx.stats.droppedInstances, 3)
  assert.equal(scene.children.find((m) => m.name.includes('decal')).instanceMatrix.array[13], 1)
  fx.update(1)
  assert.equal(fx.stats.effects, 0)
  fx.reset()
  assert.ok(Object.values(fx.stats).every((n) => n === 0))
  fx.dispose()
  assert.equal(scene.children.length, 0)
})
test('one launch in either camera space and no change to pose or trajectory', () => {
  const l = new Object3D(),
    r = new Object3D(),
    fromCamera = new PerspectiveCamera(),
    toCamera = new PerspectiveCamera()
  toCamera.position.x = 2
  toCamera.updateMatrixWorld()
  l.position.set(-0.1, 0, -1)
  r.position.set(0.1, 0, -1)
  const shot = { x: 5, y: 0, z: -7, vx: 2, vy: 0, vz: -10 }
  for (const first of [true, false]) {
    const rig = vfxHands({ l, r, ...(first ? { fromCamera, toCamera } : {}) })
    rig.update(null, shot, 0)
    assert.ok(Math.abs(rig.sockets.launch.x - (first ? 2.1 : 0.1)) < 1e-5)
    rig.update(null, shot, 0.25)
    assert.equal(rig.sockets.launch.z, -7)
    assert.equal(r.position.x, 0.1)
  }
  assert.equal(vfxHands({ l }).update(null), false)
})
test('surface height is a read-only presentation query, one practical light is borrowed', () => {
  const light = { color: { copy() {} }, position: new Vector3(), intensity: 0 }
  const r = compileVfx({
    version: 2,
    id: 'rise',
    components: [
      { type: 'wave', id: 'wave', surface: 0.15 },
      { type: 'core', id: 'light', power: 4 },
    ],
  })
  const scene = new Scene(),
    fx = createVfx(scene, { height: (x, z) => 2 + x + z, light })
  const noHeight = createVfx(new Scene())
  assert.throws(() => noHeight.play(r), /surface/)
  fx.play(r)
  fx.update(0.1)
  const data = scene.children.find((m) => m.visible).geometry.attributes.tint.data.array
  assert.ok(Math.abs(data[1] - 2.15 - data[0] - data[2]) < 1e-5)
  assert.equal(light.intensity, 4)
  fx.reset()
  assert.equal(light.intensity, 0)
  fx.dispose()
  noHeight.dispose()
})
test('v2 coverage proxy and grouped despawn leave v1 limits unchanged', () => {
  const scene = new Scene(),
    fx = createVfx(scene, { coverage: 0.5 })
  const r = compileVfx({ version: 2, id: 'smoke', components: [{ type: 'core', id: 'large', size: 5 }] })
  const ids = [fx.play(r), fx.play(r)]
  fx.update(0.1, new Vector3(0, 0, 1))
  assert.equal(fx.stats.droppedCoverage, 2)
  assert.equal(fx.stopMany(ids), 2)
  assert.equal(fx.stopMany(ids), 0)
  fx.dispose()
})
