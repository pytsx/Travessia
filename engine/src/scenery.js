import * as T from 'three'

const scenes = new WeakMap()

// Static world-space bounds belong to the level. The camera and the
// reflected view have different clip planes, so each draw picks its own
// subset from the original matrices, never from the previous draw.
export function staticScenery(scene, root) {
  if (scenes.has(scene)) throw new Error('Static scenery already registered')
  root.updateWorldMatrix(true, true)
  const batches = []
  root.traverse((o) => {
    if (!o.isMesh) return
    if (o.castShadow) o.userData.staticShadow = true
    if (!o.isInstancedMesh || o.count < 12 || o.instanceColor || o.morphTexture) return
    const local = new T.Matrix4()
    const all = o.instanceMatrix.array.slice(0, o.count * 16)
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
    o.computeBoundingSphere()
    const bounds = Array.from({ length: o.count }, (_, i) => {
      local.fromArray(all, i * 16).premultiply(o.matrixWorld)
      return o.geometry.boundingSphere.clone().applyMatrix4(local)
    })
    o.instanceMatrix.setUsage(T.DynamicDrawUsage)
    const selected = new Int32Array(bounds.length).fill(-1)
    const cull = (frustum) => {
      let n = 0,
        changed = false
      for (let i = 0; i < bounds.length; i++) {
        if (!frustum.intersectsSphere(bounds[i])) continue
        if (selected[n] !== i) {
          o.setMatrixAt(n, local.fromArray(all, i * 16))
          selected[n] = i
          changed = true
        }
        n++
      }
      o.count = n
      if (changed) {
        o.instanceMatrix.clearUpdateRanges()
        o.instanceMatrix.addUpdateRange(0, n * 16)
        o.instanceMatrix.needsUpdate = true
      }
    }
    batches.push(cull)
    if (o.castShadow) o.userData.shadowCull = cull
  })
  const frustum = new T.Frustum(),
    vp = new T.Matrix4()
  scenes.set(scene, (camera) => {
    frustum.setFromProjectionMatrix(
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (const cull of batches) cull(frustum)
  })
}

export function selectScenery(scene, camera) {
  scenes.get(scene)?.(camera)
}

export function hasScenery(scene) {
  return scenes.has(scene)
}
