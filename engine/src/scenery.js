import { monitor } from './diagnostics.js'
import { uploadInstances } from './instances.js'
import { DepthPyramid } from './occlusion.js'
import * as T from 'three'

const scenes = new WeakMap()

// Static meshes may also cache depth. For a rigid assembly only the instance
// matrices are constant: its parent can translate, scale and rotate every frame.
export function staticScenery(scene, root, { immutableColors = false } = {}) {
  register(scene, root, true, immutableColors)
}
export function rigidScenery(scene, root) {
  register(scene, root, false)
}

// Pull back world planes with Mᵀ. This also works with singular transforms.
// Keep the world-space tolerance used at shared borders and shadow seams.
const transpose = new T.Matrix4()
const coefficients = new T.Vector4()
const localView = new T.Frustum()
function localFrustum(frustum, matrix) {
  transpose.copy(matrix).transpose()
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant } = frustum.planes[i]
    const p = coefficients.set(n.x, n.y, n.z, constant).applyMatrix4(transpose)
    localView.planes[i].setComponents(p.x, p.y, p.z, p.w + 1e-5)
  }
  return localView
}

function samePlanes(a, b) {
  for (let i = 0; i < 6; i++) if (!a.planes[i].equals(b.planes[i])) return false
  return true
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
    leaves.push(box.clone())
    aggregate.union(box)
    if ((i + 1) % 16 === 0 || i + 1 === o.count) {
      groups.push({ box: aggregate.clone(), end: i + 1 })
      aggregate.makeEmpty()
    }
  }
  o.instanceMatrix.setUsage(T.DynamicDrawUsage)
  // Per-instance RGB is another immutable source stream. Keep it aligned
  // with the matrix after every change of camera, including a full restore.
  const color = o.instanceColor
  const rgb = color?.array.slice(0, o.count * 3)
  if (color) color.setUsage(T.DynamicDrawUsage)
  const selected = Int32Array.from(leaves, (_, i) => i)
  const clip = new T.Matrix4()
  const previous = new T.Frustum(), transform = new T.Matrix4()
  let cached = false, count, version
  return (frustum, hiz) => {
    // Only the most recent compacted list lives in the instance buffer.
    // Comparing actual planes covers the shadow camera and oblique mirrors.
    if (cached && frustum && !hiz && count === o.count && version === o.instanceMatrix.version &&
        transform.equals(o.matrixWorld) && samePlanes(previous, frustum)) return
    cached = false
    if (hiz) clip.multiplyMatrices(vp, o.matrixWorld)
    const view = frustum && localFrustum(frustum, o.matrixWorld)
    let n = 0,
      start = 0,
      first = Infinity,
      last = 0
    for (const group of groups) {
      if ((!view || view.intersectsBox(group.box)) && !hiz?.hidden(group.box, clip))
        for (let i = start; i < group.end; i++) {
          if (view && !view.intersectsBox(leaves[i])) continue
          if (hiz?.hidden(leaves[i], clip)) continue
          if (selected[n] !== i) {
            o.setMatrixAt(n, local.fromArray(all, i * 16))
            if (rgb) color.setXYZ(n, rgb[i*3], rgb[i*3+1], rgb[i*3+2])
            selected[n] = i
            first = Math.min(first, n)
            last = n + 1
          }
          n++
        }
      start = group.end
    }
    o.count = n
    uploadInstances(o.instanceMatrix, first, last)
    if (color) uploadInstances(color, first, last)
    if (frustum && !hiz) {
      previous.copy(frustum)
      transform.copy(o.matrixWorld)
      count = n
      version = o.instanceMatrix.version
      cached = true
    }
  }
}

function register(scene, root, fixed, immutableColors) {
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
      o.count < 2 ||
      (o.instanceColor && (!immutableColors || o.instanceColor.itemSize !== 3 || o.instanceColor.count < o.count ||
          o.instanceColor.normalized || !o.instanceColor.isInstancedBufferAttribute || o.instanceColor.meshPerAttribute !== 1)) ||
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
// The WebGL depth buffer handles opaque surfaces by default. Keep the
// bounded CPU prefilter available for A/B measurements on GPU-bound scenes.
const softwareDefault = new URLSearchParams(globalThis.location?.search).get('hiz') === '1'
let pyramid
export function selectScenery(scene, camera, viewport, pass) {
  const registry = scenes.get(scene)
  if (!registry) return
  frustum.setFromProjectionMatrix(
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  if (pass) monitor.mark(pass + ': frustum')
  let active = false
  if (viewport && camera.isPerspectiveCamera && (scene.userData.softwareHiZ ?? softwareDefault)) {
    pyramid ??= new DepthPyramid()
    active = pyramid.build(registry.keys(), vp, viewport.width, viewport.height)
    if (pass) monitor.mark(pass + ': pirâmide de oclusão')
  }
  for (const [root, batches] of registry) {
    // Visibility scopes can suppress a registered assembly for this draw
    // (e.g. an opaque atmospheric transition). Leave its compacted list and
    // pending ranges intact until a visible pass selects them again.
    if (!root.visible) continue
    for (const cull of batches) cull(frustum, active ? pyramid : null)
  }
  if (pass) {
    monitor.mark(pass + ': seleção de instâncias')
    monitor.event(pass + ': rejeições por oclusão', active ? pyramid.rejected : 0)
  }
  if (viewport) scene.userData.occluded = active ? pyramid.rejected : 0
}

export function hasScenery(scene) {
  return scenes.has(scene)
}

// A cubemap sees all directions. Undo the previous eye's compacted list.
export function allScenery(scene) {
  const registry = scenes.get(scene)
  if (registry) for (const batches of registry.values()) for (const select of batches) select(null)
}
