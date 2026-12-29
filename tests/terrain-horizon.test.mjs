import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { terrainHorizon, sectors } from '@travessia/engine/graphics'

function field(axis, notch = false) {
  const geo = new T.PlaneGeometry(48, 48, 48, 48).rotateX(-Math.PI/2)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    if (Math.abs(axis === 'x' ? x : z) <= 2 && !(notch && (axis === 'x' ? z : x) === 0))
      p.setY(i, 3)
  }
  return new T.Mesh(geo, new T.MeshBasicMaterial())
}
function eye(x, z, y = 2) {
  const camera = new T.PerspectiveCamera(60, 1.6, .06, 90)
  camera.position.set(x,y,z)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  return camera
}
const box = (x, z) => new T.Box3().setFromCenterAndSize(new T.Vector3(x,0,z), new T.Vector3(2,.2,2))

test('Every rejected box lies behind real front-facing triangles on both axes and signs', () => {
  const ray = new T.Raycaster(), target = new T.Vector3()
  for (const axis of ['x','z']) for (const sign of [-1,1]) {
    const mesh = field(axis), x = axis === 'x' ? 12*sign : 0, z = axis === 'z' ? 12*sign : 0
    const cam = eye(x,z), hidden = terrainHorizon(mesh,48)(cam)
    const behind = box(-x,-z)
    assert.equal(hidden(behind), true)
    assert.equal(terrainHorizon(field(axis,true),48)(cam)(behind), false)
    assert.equal(hidden(box(x/2,z/2)), false)
    for (const lateral of [-10,-4,0,5,8]) {
      const b = box(x ? -x : lateral, z ? -z : lateral)
      assert.ok(hidden(b))
      for (let i = 0; i < 8; i++) {
        target.set(i&1 ? b.min.x : b.max.x, i&2 ? b.min.y : b.max.y, i&4 ? b.min.z : b.max.z)
        ray.far = cam.position.distanceTo(target)*.8
        ray.set(cam.position, target.sub(cam.position).normalize())
        assert.ok(ray.intersectObject(mesh,false).length)
      }
    }
    behind.max.y = 20
    assert.equal(hidden(behind), false)
  }
})

test('Near-plane intersections, changes of pose or grid and incomplete coverage fail open', () => {
  const mesh = field('z'), horizon = terrainHorizon(mesh,48), cam = eye(0,12)
  assert.equal(horizon(eye(0,12,.05)), null)
  assert.equal(horizon(eye(0,24)), null)
  assert.equal(horizon(new T.OrthographicCamera()), null)
  assert.ok(!horizon(eye(0,-8))(box(0,-12)))
  mesh.position.x = 2
  mesh.updateMatrixWorld()
  assert.equal(horizon(cam), null)
  mesh.position.x = 0
  mesh.updateMatrixWorld()
  mesh.material.transparent = true
  assert.equal(horizon(cam), null)
  mesh.material.transparent = false
  assert.ok(horizon(cam))
  mesh.geometry.attributes.position.needsUpdate = true
  assert.equal(horizon(cam), null)
  mesh.geometry.index.array[90]++
  assert.throws(() => terrainHorizon(mesh,48), /unbroken/)
})

test('The mirror restores the main mask, then moving past the ridge reveals the full frustum', () => {
  const mesh = field('z'), geo = mesh.geometry, horizon = terrainHorizon(mesh,48)
  const cull = sectors(mesh,48,48,2,2), cam = eye(0,12)
  cull(cam)
  const before = geo.drawRange.count
  cull(cam, null, horizon(cam))
  const main = geo.index.array.slice(0,geo.drawRange.count), version = geo.index.version
  assert.ok(main.length > 0 && main.length < before)
  cull(cam, null, horizon(cam))
  assert.equal(geo.index.version,version)
  const restore = cull.reflected({intersectsBox:()=>true})
  assert.equal(geo.drawRange.count,geo.index.count)
  restore()
  assert.deepEqual(geo.index.array.slice(0,geo.drawRange.count),main)
  cull(cam, new T.Vector2(), horizon(cam))
  assert.equal(geo.drawRange.count,before)
  const next = eye(0,-6)
  next.lookAt(0,0,-20)
  next.updateMatrixWorld()
  cull(next,null,horizon(next))
  const moved = geo.drawRange.count
  cull(next)
  assert.equal(geo.drawRange.count,moved)
})

test('The editor margin contains every subpixel view without changing the camera projection', () => {
  const mesh = field('z'), cull = sectors(mesh,48,48,1,1), cam = eye(0,12)
  const { index, drawRange } = mesh.geometry
  const original = cam.projectionMatrix.clone()
  cull(cam,null,null,2/96)
  assert.ok(original.equals(cam.projectionMatrix))
  const ids = new Set()
  for (let i = 0; i < drawRange.count; i += 6) ids.add(index.array[i])
  assert.ok(ids.size > 0 && ids.size < 48*48)
  for (const x of [-1,1]) for (const y of [-1,1]) {
    cam.projectionMatrix.copy(original)
    cam.projectionMatrix.elements[8] += x/128
    cam.projectionMatrix.elements[9] += y/96
    cull(cam)
    for (let i = 0; i < drawRange.count; i += 6) assert.ok(ids.has(index.array[i]))
  }
})
