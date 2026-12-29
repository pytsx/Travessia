import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { shadowFootprint } from '../engine/src/shadow-footprint.js'

test('Depth reuse tracks actual bones, changed indices, instances and unknown deformation', () => {
  const material = new T.MeshDepthMaterial(), vp = new T.Matrix4()
  const g = new T.BoxGeometry(.1, .1, .1)
  const n = g.attributes.position.count
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array(n).fill([0,1,0,0]).flat(),4))
  g.setAttribute('skinWeight', new T.Float32BufferAttribute(Array(n).fill([.5,.5,0,0]).flat(),4))
  const arm = new T.SkinnedMesh(g, material), a = new T.Bone(), b = new T.Bone()
  arm.add(a, b)
  arm.bind(new T.Skeleton([a, b]))
  arm.position.set(.5, .4, .5)
  const instances = new T.InstancedMesh(new T.BoxGeometry(.1,.1,.1), material, 2)
  const cache = shadowFootprint(1024)
  function step() {
    arm.updateMatrixWorld()
    return cache.update([arm, instances], vp, material)
  }
  assert(step())
  assert(!step())
  const right = () => cache.rect.x + cache.rect.z
  const initial = .55 * 1024
  b.position.x += .3
  assert(step())
  assert(right() >= initial)
  b.position.x += .01
  assert(step())
  for (let i = 0; i < n; i++) {
    const p = arm.getVertexPosition(i, new T.Vector3()).applyMatrix4(arm.matrixWorld)
    assert(p.x * 1024 <= right() && p.x * 1024 >= cache.rect.x)
  }
  instances.setMatrixAt(1, new T.Matrix4().makeTranslation(.94,0,0))
  assert(step())
  instances.setMatrixAt(1, new T.Matrix4().makeTranslation(.83,0,0))
  assert(step())
  assert(right() >= .99 * 1024)
  assert(!step())
  g.index.needsUpdate = true
  assert(step())
  arm.material = new T.ShaderMaterial()
  assert(step())
  assert(step())
  assert.deepEqual(cache.rect.toArray(), [0,0,1024,1024])
})
