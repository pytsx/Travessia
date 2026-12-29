import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { rigidScenery, batchHalos, Display } from '@travessia/engine/graphics'

test('Planos locais preservam todas as caixas visíveis com rotação, escala e câmeras alternadas', () => {
  const scene = new T.Scene(),
    root = new T.Group(),
    geometry = new T.BoxGeometry(2, 0.25, 1)
  const batch = new T.InstancedMesh(geometry, new T.MeshBasicMaterial(), 99)
  batch.castShadow = true
  root.add(batch)
  scene.add(root)
  const m = new T.Matrix4()
  for (let i = 0; i < batch.count; i++) {
    m.makeRotationY(i * 0.3).setPosition(
      (i % 11) * 3 - 15,
      Math.sin(i),
      Math.floor(i / 11) * 5 - 20,
    )
    batch.setMatrixAt(i, m)
  }
  const all = batch.instanceMatrix.array.slice()
  rigidScenery(scene, root)
  assert.ok(!batch.userData.staticShadow)
  const cam = new T.PerspectiveCamera(58, 1.7, 0.08, 55)
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    box = new T.Box3()
  for (let k = 0; k < 54; k++) {
    root.rotation.set(0.02 * k, 0.23 * k, 0.008 * k)
    root.scale.set(0.65 + k * 0.01, 1.3, 1.8)
    root.position.set(8 * Math.sin(k), 0, -6)
    scene.updateMatrixWorld()
    cam.position.set(8 * Math.cos(k), 3, 7)
    cam.lookAt(0, 0, k % 2 ? -20 : 20)
    cam.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    )
    batch.userData.shadowCull(frustum)
    const expected = []
    for (let i = 0; i < all.length; i += 16) {
      box.copy(geometry.boundingBox).applyMatrix4(m.fromArray(all, i))
      const corners = Array.from({ length: 8 }, (_, j) =>
        new T.Vector3(
          j & 1 ? box.max.x : box.min.x,
          j & 2 ? box.max.y : box.min.y,
          j & 4 ? box.max.z : box.min.z,
        ).applyMatrix4(batch.matrixWorld),
      )
      if (frustum.planes.every((p) => corners.some((c) => p.distanceToPoint(c) >= -1e-5)))
        expected.push(...all.slice(i, i + 16))
    }
    assert.deepEqual([...batch.instanceMatrix.array.slice(0, batch.count * 16)], expected)
  }
})
test('Luzes aditivas fixas compartilham lote sem incorporar fumaça ou sprites girados', () => {
  const root = new T.Group(),
    map = new T.Texture()
  for (let i = 0; i < 60; i++) {
    const s = new T.Sprite(
      new T.SpriteMaterial({ map, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.2 }),
    )
    s.position.set(i, 3, 0)
    root.add(s)
  }
  root.children[0].material.blending = T.NormalBlending
  root.children[1].material.rotation = 1
  const finiteHalo=root.children[2];finiteHalo.material.userData.vfxDepthEnvelope=.6
  batchHalos(root)
  assert.equal(root.children.length, 4)
  assert.equal(root.children[2],finiteHalo)
  assert.equal(root.children[3].count, 57)
  assert.equal(root.children[3].material.map, map)
  assert.equal(root.children[3].instanceMatrix.array[12], 3)
})
test('Pré-aquecimento restaura o alvo anterior e libera o temporário mesmo em erro', () => {
  const previous = {},
    targets = []
  let released = false
  const gl = {
    getRenderTarget: () => previous,
    setRenderTarget: (t) => targets.push(t),
    clear() {
      targets[0].addEventListener('dispose', () => (released = true))
      throw Error('simulado')
    },
  }
  assert.throws(
    () => Display.prototype.prime.call({ gl }, new T.Scene(), new T.PerspectiveCamera()),
    /simulado/,
  )
  assert.equal(targets.at(-1), previous)
  assert.ok(released)
})

import { occluder, staticScenery } from '@travessia/engine/graphics'
import { selectScenery } from '../engine/src/scenery.js'
test('Hi-Z preserva frestas, recortes e peças próximas, sem herdar oclusão entre vistas', () => {
  const scene = new T.Scene(),
    root = new T.Group()
  scene.add(root)
  const wall = new T.Group()
  wall.position.z = -5
  scene.add(wall)
  occluder(wall, 6, 6)
  staticScenery(scene, wall)
  const items = new T.InstancedMesh(new T.BoxGeometry(0.2, 0.2, 0.2), new T.MeshBasicMaterial(), 35)
  root.add(items)
  const m = new T.Matrix4()
  for (let i = 0; i < 32; i++) items.setMatrixAt(i, m.makeTranslation((i % 5) * 0.1, 0, -10))
  items.setMatrixAt(32, m.makeTranslation(0, 0, -4))
  items.setMatrixAt(33, m.makeTranslation(6, 0, -10))
  items.setMatrixAt(34, m.makeTranslation(7, 0, -10))
  rigidScenery(scene, root)
  const cam = new T.PerspectiveCamera(90, 2, 0.1, 100)
  const view = () => {
    scene.updateMatrixWorld()
    cam.updateMatrixWorld()
    selectScenery(scene, cam, { width: 800, height: 400 })
  }
  view()
  assert.equal(items.count, 35)
  assert.equal(scene.userData.occluded, 0)
  scene.userData.softwareHiZ = true
  view()
  assert.equal(items.count, 3)
  assert.ok(scene.userData.occluded > 0)
  scene.userData.softwareHiZ = false
  view()
  assert.equal(items.count, 35)
  assert.equal(scene.userData.occluded, 0)
  scene.userData.softwareHiZ = true
  selectScenery(scene, cam)
  assert.equal(items.count, 35)
  wall.visible = false
  view()
  assert.equal(items.count, 35)
  wall.visible = true
  wall.position.z = -0.05
  view()
  assert.equal(items.count, 35)
  wall.position.z = -5
  view()
  assert.equal(items.count, 3)
  cam.position.x = 7.5
  view()
  assert.equal(items.count, 35)
})

import { passFilter } from '../engine/src/instances.js'
test('O reflexo compacta lotes sem trocar a ordem, perder o vento ou alterar a vista principal', () => {
  const m = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 5)
  const matrix = new T.Matrix4()
  for (const [i, x] of [4, 0, 1.6, 8, 0.5].entries())
    m.setMatrixAt(i, matrix.makeTranslation(x, 0, 0))
  const original = m.instanceMatrix.array.slice()
  const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4())
  for (const pad of [0, 0.2]) {
    const filter = passFilter(m, pad)
    const restore = filter(frustum)
    assert.equal(m.count, pad ? 3 : 2)
    assert.equal(m.instanceMatrix.array[12], 0)
    assert.equal(m.instanceMatrix.array[16 * (m.count - 1) + 12], 0.5)
    m.instanceMatrix.clearUpdateRanges()
    restore()
    assert.equal(m.count, 5)
    assert.deepEqual(m.instanceMatrix.array, original)
    assert.equal(m.instanceMatrix.updateRanges.length, 1)
  }
  assert.throws(() => passFilter(m, -1))
})

import { DepthPyramid } from '../engine/src/occlusion.js'
test('Hi-Z opcional limita projeções grandes à grade sem invadir a próxima linha', () => {
  const scene = new T.Scene()
  const wall = new T.Group()
  scene.add(wall)
  const pyramid = new DepthPyramid()
  const vp = new T.Matrix4()
  occluder(wall, 1.5, 0.5, 1.25, -0.25)
  assert.ok(pyramid.build([wall], vp, 1912, 994))
  assert.equal(pyramid.levels[0][20 * 128], Infinity)
  assert.equal(pyramid.levels[0][20 * 128 + 110], 1)
  const large = new T.Group()
  scene.add(large)
  occluder(large, 100, 100)
  assert.ok(pyramid.build([large], vp, 1912, 994))
  assert.equal(pyramid.written, 128 * 64)
})

test('Giro completo junto à parede mantém a interseção com o plano próximo', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(3, 3, 0.25), new T.MeshBasicMaterial(), 2)
  mesh.setMatrixAt(0, new T.Matrix4().makeTranslation(0, 0, -0.11))
  mesh.setMatrixAt(1, new T.Matrix4().makeTranslation(0, 0, 5))
  const filter = passFilter(mesh, 0),
    cam = new T.PerspectiveCamera(70, 1, 0.045, 100),
    f = new T.Frustum()
  const box = new T.Box3(new T.Vector3(-1.5, -1.5, -0.235), new T.Vector3(1.5, 1.5, 0.015))
  for (let i = 0; i <= 72; i++) {
    cam.rotation.y = (i * Math.PI) / 36
    cam.updateMatrixWorld()
    f.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    )
    const restore = filter(f)
    if (f.intersectsBox(box)) assert.ok(mesh.count > 0 && mesh.instanceMatrix.array[14] < 0)
    restore()
    assert.equal(mesh.count, 2)
  }
})

test('An unchanged light can reuse the last list, but never a different eye, root or cubemap', () => {
  const scene = new T.Scene(), root = new T.Group()
  const batch = new T.InstancedMesh(new T.BoxGeometry(.1,.1,.1), new T.MeshBasicMaterial(), 3)
  batch.castShadow = true
  root.add(batch)
  scene.add(root)
  for (let i = 0; i < 3; i++) batch.setMatrixAt(i, new T.Matrix4().makeTranslation(i * 8, 0, 0))
  rigidScenery(scene, root)
  const select = batch.userData.shadowCull
  const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4())
  const x = () => batch.instanceMatrix.array[12]
  select(frustum)
  assert.equal(batch.count, 1)
  const original = T.Frustum.prototype.intersectsBox
  let calls = 0
  try {
    T.Frustum.prototype.intersectsBox = function (b) { calls++; return original.call(this,b) }
    select(frustum.clone())
    assert.equal(calls, 0)
    root.position.x = -8
    scene.updateMatrixWorld()
    select(frustum)
    assert(calls > 0)
    assert.equal(x(), 8)
    select(null)
    assert.equal(batch.count, 3)
    select(frustum)
    assert.equal(x(), 8)
    frustum.setFromProjectionMatrix(new T.Matrix4().makeTranslation(-8,0,0))
    select(frustum)
    assert.equal(x(), 16)
  } finally {
    T.Frustum.prototype.intersectsBox = original
  }
})

test('Rigid attachments batch per material and respect animated parents and disposal', async () => {
  const { dynamic } = await import('../engine/src/meshes.js')
  const scene = new T.Scene(), rig = new T.Group(), hand = new T.Group()
  const geo = new T.BoxGeometry(), mat = new T.MeshStandardMaterial()
  const parts = Array.from({ length: 5 }, () => new T.Mesh(geo, mat))
  scene.add(rig)
  rig.add(hand, ...parts.slice(3))
  hand.add(...parts.slice(0,3))
  const update = dynamic(scene, [rig], o => o !== parts[4])
  const draw = scene.children.find(o => o.isInstancedMesh)
  let releases = 0
  draw.addEventListener('dispose',()=>releases++)
  update()
  assert.equal(draw.count, 4)
  assert.equal(parts[4].layers.mask, 1)
  assert.equal(parts[0].layers.mask, 0)
  hand.visible = false
  update()
  assert.equal(draw.count, 1)
  hand.visible = true
  hand.position.x = 2
  parts[1].visible = false
  update()
  assert.equal(draw.count, 3)
  assert.equal(draw.instanceMatrix.array[12], 2)
  update.dispose()
  update.dispose()
  assert.equal(releases, 1)
  assert.equal(draw.parent, null)
  assert(parts.every(p => p.layers.mask === 1))
  assert.equal(parts[1].visible, false)
})

test('Oblique plane rejects a parallel slender batch behind it and keeps a displaced tip',()=>{
  const mesh = new T.InstancedMesh(new T.BoxGeometry(6,.1,.1),new T.MeshBasicMaterial(),1)
  mesh.setMatrixAt(0,new T.Matrix4().makeRotationZ(-Math.PI/4))
  mesh.position.set(-.1,-.1,0)
  mesh.updateMatrixWorld()
  const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().makeScale(.1,.1,.1))
  frustum.planes[0].set(new T.Vector3(1,1,0).normalize(),0)
  const restore = passFilter(mesh)(frustum)
  assert.equal(mesh.count,0)
  restore()
  assert.equal(mesh.count,1)
  passFilter(mesh,.15)(frustum)
  assert.equal(mesh.count,1)
})

test('immutable instance colours follow geometry across eyes, partial uploads and probe restores', async () => {
  const {allScenery} = await import('../engine/src/scenery.js')
  const scene = new T.Scene(), eye = new T.PerspectiveCamera(60,1,.1,50)
  const colored = () => {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),4)
    for(let i=0;i<4;i++){
      mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(10*i,0,-4))
      mesh.setColorAt(i,new T.Color(i+1,i/2,i*3))
    }
    scene.add(mesh)
    return mesh
  }
  const batch=colored(), dynamic=colored()
  staticScenery(scene,batch,{immutableColors:true})
  staticScenery(scene,dynamic)
  for(const x of [30,10,70,0,20]){
    eye.position.x=x
    eye.updateMatrixWorld()
    selectScenery(scene,eye)
    assert.equal(dynamic.count,4)
    assert.equal(batch.count,x>30?0:1)
    if(batch.count){
      assert.equal(batch.instanceMatrix.array[12],x)
      assert.deepEqual(Array.from(batch.instanceColor.array.slice(0,3)),[x/10+1,x/20,3*x/10])
      assert.deepEqual(batch.instanceColor.updateRanges,[{start:0,count:3}])
      const version=batch.instanceColor.version
      selectScenery(scene,eye)
      assert.equal(batch.instanceColor.version,version)
    }
  }
  eye.position.z=17
  eye.updateMatrixWorld()
  selectScenery(scene,eye)
  assert.equal(batch.count,3)
  assert.deepEqual(batch.instanceColor.updateRanges,[{start:0,count:9}])
  allScenery(scene)
  assert.equal(batch.count,4)
  assert.deepEqual(batch.instanceColor.array,dynamic.instanceColor.array)
  assert.deepEqual(batch.instanceMatrix.array,dynamic.instanceMatrix.array)
  assert.deepEqual(batch.instanceColor.updateRanges,[{start:0,count:9}])
})
