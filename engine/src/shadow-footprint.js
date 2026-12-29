import { Box3, Matrix4, Object3D, Vector3, Vector4 } from 'three'

// The solid depth override has no vertex displacement. Cache bind-space
// bounds, never a posed SkinnedMesh.boundingSphere from an earlier frame.
// A vertex with non-negative normalized weights lies in the convex hull
// of its per-bone positions, also after the orthographic light transform.
const bounds = new WeakMap()
const point = new Vector3(), endpoint = new Vector3()
function localBounds(geometry) {
  const { position, skinIndex, skinWeight } = geometry.attributes
  if (!position || position.isGLBufferAttribute) return
  const morph = geometry.morphAttributes.position?.[0]
  if (position.isInterleavedBufferAttribute || skinIndex?.isInterleavedBufferAttribute ||
      skinWeight?.isInterleavedBufferAttribute || morph?.isInterleavedBufferAttribute) return
  const prior = bounds.get(geometry)
  if (prior && prior.morph === morph && prior.m === morph?.version && prior.position === position && prior.version === position.version &&
      prior.indices === skinIndex && prior.i === skinIndex?.version &&
      prior.weights === skinWeight && prior.w === skinWeight?.version) return prior
  const entry = { morph, m: morph?.version, position, version: position.version, indices: skinIndex, i: skinIndex?.version,
    weights: skinWeight, w: skinWeight?.version, box: new Box3().setFromBufferAttribute(position) }
  bounds.set(geometry, entry)
  if (!skinIndex || !skinWeight) return entry
  const boxes = []
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    if (morph) endpoint.fromBufferAttribute(morph, i).add(point)
    let sum = 0
    for (let j = 0; j < 4; j++) {
      const weight = skinWeight.getComponent(i, j)
      if (weight === 0) continue
      const bone = skinIndex.getComponent(i, j)
      if (!(weight > 0) || !Number.isInteger(bone) || bone < 0) return entry
      const box = boxes[bone] ??= new Box3()
      box.expandByPoint(point)
      if (morph) box.expandByPoint(endpoint)
      sum += weight
    }
    if (Math.abs(sum - 1) > 1e-6) return entry
  }
  entry.bones = boxes
  return entry
}

// Only restore the PREVIOUS silhouette from baked depth. New casters write
// everywhere, including outside the old rectangle. No clipped dynamic draw.
export function shadowFootprint(size) {
  const rect = new Vector4(0, 0, size, size)
  const union = new Box3(), box = new Box3(), next = new Box3()
  const world = new Matrix4(), local = new Matrix4(), projected = new Matrix4()
  const records = new WeakMap()
  let epoch = 0, count = 0, changed = false, full = false, previous = 0
  function include(state, index, source, matrix) {
    const prev = state.transforms[index] ??= new Matrix4()
    if (!matrix.equals(prev)) state.dirty = true
    prev.copy(matrix)
    // An affine light transform needs only the two screen rows. The extrema
    // of each row on a box are the sums of its signed endpoint products.
    const a = source.min, b = source.max, m = matrix.elements
    const x0 = m[0]*a.x, x1 = m[0]*b.x, x2 = m[4]*a.y, x3 = m[4]*b.y, x4 = m[8]*a.z, x5 = m[8]*b.z
    const y0 = m[1]*a.x, y1 = m[1]*b.x, y2 = m[5]*a.y, y3 = m[5]*b.y, y4 = m[9]*a.z, y5 = m[9]*b.z
    box.min.set(m[12]+Math.min(x0,x1)+Math.min(x2,x3)+Math.min(x4,x5),
      m[13]+Math.min(y0,y1)+Math.min(y2,y3)+Math.min(y4,y5), 0)
    box.max.set(m[12]+Math.max(x0,x1)+Math.max(x2,x3)+Math.max(x4,x5),
      m[13]+Math.max(y0,y1)+Math.max(y2,y3)+Math.max(y4,y5), 0)
    next.union(box)
  }
  function visit(o, vp, solid) {
    const g = o.geometry
    // One relative position morph in [0,1] is bounded by its two endpoints.
    const weights = o.morphTargetInfluences
    if (o.material !== solid || o.isBatchedMesh || o.onBeforeRender !== Object3D.prototype.onBeforeRender ||
        (weights && !(o.isSkinnedMesh && g.morphTargetsRelative && weights.length === 1 &&
          g.morphAttributes.position?.length === 1 && weights[0] >= 0 && weights[0] <= 1)) ||
        g.isInstancedBufferGeometry || o.morphTexture) {
      full = changed = true
      return
    }
    const source = localBounds(g)
    if (!source || (o.isSkinnedMesh && !source.bones)) {
      full = changed = true
      return
    }
    let state = records.get(o)
    if (!state) records.set(o, state = { transforms: [], area: new Box3() })
    if (state.epoch === epoch - 1) previous++
    next.makeEmpty()
    const n = o.isInstancedMesh ? o.count : o.isSkinnedMesh ? o.skeleton.bones.length : 1
    state.dirty = state.epoch !== epoch - 1 || state.source !== source || state.n !== n ||
        state.index !== g.index || state.version !== g.index?.version ||
        state.start !== g.drawRange.start || state.count !== g.drawRange.count || state.weight !== weights?.[0]
    state.weight = weights?.[0]
    state.epoch = epoch
    state.source = source
    state.n = n
    state.index = g.index
    state.version = g.index?.version
    state.start = g.drawRange.start
    state.count = g.drawRange.count
    world.multiplyMatrices(vp, o.matrixWorld)
    if (o.isSkinnedMesh) {
      const { bones, boneInverses } = o.skeleton
      world.multiply(o.bindMatrixInverse)
      for (let i = 0; i < source.bones.length; i++) {
        if (!source.bones[i]) continue
        if (!bones[i] || !boneInverses[i]) {
          full = changed = true
          return
        }
        projected.copy(world).multiply(bones[i].matrixWorld).multiply(boneInverses[i]).multiply(o.bindMatrix)
        include(state, i, source.bones[i], projected)
      }
    } else if (o.isInstancedMesh) {
      for (let i = 0; i < n; i++) {
        o.getMatrixAt(i, local)
        include(state, i, source.box, projected.multiplyMatrices(world, local))
      }
    } else include(state, 0, source.box, world)
    if (state.dirty) {
      changed = true
      union.union(state.area)
      state.area.copy(next)
    }
  }
  return {
    rect,
    update(moving, vp, solid, incremental = true) {
      epoch++
      changed = moving.length !== count
      previous = 0
      full = false
      union.makeEmpty()
      for (const o of moving) visit(o, vp, solid)
      // Removed, replaced or unsupported casters cannot be erased locally.
      if (previous !== count || !incremental) full = true
      count = moving.length
      const { min, max } = union
      if (full || !Number.isFinite(min.x + min.y + max.x + max.y)) rect.set(0, 0, size, size)
      else {
        // Two texels cover rasterization and float skinning roundoff.
        const x = Math.max(0, Math.floor(min.x * size) - 2)
        const y = Math.max(0, Math.floor(min.y * size) - 2)
        const w = Math.min(size, Math.ceil(max.x * size) + 2) - x
        const h = Math.min(size, Math.ceil(max.y * size) + 2) - y
        if (w > 0 && h > 0) rect.set(x, y, w, h)
        else rect.set(0, 0, 0, 0)
      }
      // An unchanged object must redraw if any of its pixels were restored.
      // Otherwise the combined attachment still contains its exact depth.
      if (changed && !full) for (const o of moving) {
        const { dirty, area } = records.get(o)
        if (!dirty && (area.max.x * size < rect.x - 2 || area.min.x * size > rect.x + rect.z + 2 ||
            area.max.y * size < rect.y - 2 || area.min.y * size > rect.y + rect.w + 2)) o.layers.mask = 0
      }
      return changed
    },
  }
}
