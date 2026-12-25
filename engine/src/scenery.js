import { DepthPyramid } from './occlusion.js'
import * as T from 'three'

const scenes = new WeakMap()

// Static meshes may also cache depth. For a rigid assembly only the instance
// matrices are constant: its parent can translate, scale and rotate every frame.
export function staticScenery(scene, root) {
  register(scene, root, true)
}
export function rigidScenery(scene, root) {
  register(scene, root, false)
}

// A plane is a covector: the pullback of p through M is M^T p. No inverse
// or normalization is necessary, even for non-uniform scale.
function pullback(planes, matrix, out) {
  const m = matrix.elements
  for (let i = 0; i < 6; i++) {
    const {
      normal: { x, y, z },
      constant: d,
    } = planes[i]
    const j = i * 4
    out[j] = x * m[0] + y * m[1] + z * m[2]
    out[j + 1] = x * m[4] + y * m[5] + z * m[6]
    out[j + 2] = x * m[8] + y * m[9] + z * m[10]
    out[j + 3] = x * m[12] + y * m[13] + z * m[14] + d
  }
}

// Support radius of an AABB along n is |n| dot halfExtent. Only retest
// planes crossing the parent. -1 rejects the whole subtree, 0 accepts it.
function classify(box, planes, mask) {
  const { center: c, extent: e } = box
  for (let i = 0; i < 6; i++) {
    const bit = 1 << i
    if (!(mask & bit)) continue
    const j = i * 4,
      x = planes[j],
      y = planes[j + 1],
      z = planes[j + 2]
    const d = c.x * x + c.y * y + c.z * z + planes[j + 3]
    const r = e.x * Math.abs(x) + e.y * Math.abs(y) + e.z * Math.abs(z) + 1e-5
    if (d < -r) return -1
    if (d > r) mask &= ~bit
  }
  return mask
}

function bounds(box) {
  return {
    center: box.getCenter(new T.Vector3()),
    extent: box.getSize(new T.Vector3()).multiplyScalar(0.5),
  }
}

function selector(o) {
  const local = new T.Matrix4(),
    all = o.instanceMatrix.array.slice(0, o.count * 16)
  if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
  o.computeBoundingSphere()
  const leaves = [],
    groups = [],
    box = new T.Box3(),
    aggregate = new T.Box3()
  // Contiguous blocks retain the original draw order and allow bulk uploads.
  for (let i = 0; i < o.count; i++) {
    box.copy(o.geometry.boundingBox).applyMatrix4(local.fromArray(all, i * 16))
    leaves.push(bounds(box))
    aggregate.union(box)
    if ((i + 1) % 16 === 0 || i + 1 === o.count) {
      groups.push({ ...bounds(aggregate), end: i + 1 })
      aggregate.makeEmpty()
    }
  }
  o.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const selected = Int32Array.from(leaves, (_, i) => i)
  const planes = new Float64Array(24)
  const clip = new T.Matrix4()
  return (frustum, hiz) => {
    if (hiz) clip.multiplyMatrices(vp, o.matrixWorld)
    pullback(frustum.planes, o.matrixWorld, planes)
    let n = 0,
      start = 0,
      first = Infinity,
      last = 0
    for (const group of groups) {
      const mask = classify(group, planes, 63)
      if (mask !== -1 && !hiz?.hidden(group, clip))
        for (let i = start; i < group.end; i++) {
          if (mask && classify(leaves[i], planes, mask) === -1) continue
          if (hiz?.hidden(leaves[i], clip)) continue
          if (selected[n] !== i) {
            o.setMatrixAt(n, local.fromArray(all, i * 16))
            selected[n] = i
            first = Math.min(first, n)
            last = n + 1
          }
          n++
        }
      start = group.end
    }
    o.count = n
    if (last) {
      // Three clears ranges after upload. A culled pass can leave a pending
      // range, so union it with this one rather than losing those writes.
      const attr = o.instanceMatrix
      for (const { start, count } of attr.updateRanges) {
        first = Math.min(first, start / 16)
        last = Math.max(last, (start + count) / 16)
      }
      attr.clearUpdateRanges()
      attr.addUpdateRange(first * 16, (last - first) * 16)
      attr.needsUpdate = true
    }
  }
}

function register(scene, root, fixed) {
  let registry = scenes.get(scene)
  if (!registry) scenes.set(scene, (registry = new Map()))
  if (registry.has(root)) throw new Error('Static scenery already registered')
  root.updateWorldMatrix(true, true)
  const batches = []
  root.traverse((o) => {
    if (!o.isMesh) return
    if (fixed && o.castShadow) o.userData.staticShadow = true
    if (
      !o.isInstancedMesh ||
      o.material.transparent ||
      o.count < 12 ||
      o.instanceColor ||
      o.morphTexture
    )
      return
    const cull = selector(o)
    batches.push(cull)
    if (o.castShadow) o.userData.shadowCull = cull
  })
  registry.set(root, batches)
}

const frustum = new T.Frustum(),
  vp = new T.Matrix4()
const pyramid = new DepthPyramid()
export function selectScenery(scene, camera, viewport) {
  const registry = scenes.get(scene)
  if (!registry) return
  frustum.setFromProjectionMatrix(
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  const active =
    viewport &&
    camera.isPerspectiveCamera &&
    pyramid.build(registry.keys(), vp, viewport.width, viewport.height)
  for (const batches of registry.values())
    for (const cull of batches) cull(frustum, active ? pyramid : null)
  if (viewport) scene.userData.occluded = active ? pyramid.rejected : 0
}

export function hasScenery(scene) {
  return scenes.has(scene)
}
