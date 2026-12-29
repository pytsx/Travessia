import { Matrix4, Vector3 } from 'three'
// A skipped pass may leave pending writes. Three clears the range on upload.
export function uploadInstances(attr, first, end) {
  if (end <= first) return
  const stride = attr.itemSize ?? 16
  for (const { start, count } of attr.updateRanges) {
    first = Math.min(first, start / stride)
    end = Math.max(end, (start + count) / stride)
  }
  attr.clearUpdateRanges()
  attr.addUpdateRange(first * stride, (end - first) * stride)
  attr.needsUpdate = true
}

// Instances have immutable rest transforms. A transient pose can be shared
// scratch storage, so never cache its identity, even for a stationary actor.
export function instanceStream(mesh) {
  const slots = []
  let first = Infinity,
    end = 0
  mesh.count = 0
  return {
    push(rest, pose = rest) {
      const i = mesh.count++
      if (rest === pose && slots[i] === rest) return
      slots[i] = pose === rest ? rest : null
      mesh.setMatrixAt(i, pose)
      first = Math.min(first, i)
      end = i + 1
    },
    finish() {
      slots.length = mesh.count
      uploadInstances(mesh.instanceMatrix, first, end)
      first = Infinity
      end = 0
    },
  }
}

// Temporarily compact world-space instance matrices for an independent pass.
// The caller owns the original order (including LOD and lighting membership).
// Only back up the suffix actually overwritten. No GPU readback.
export function passFilter(mesh, padding = 0) {
  if (mesh.instanceColor || mesh.morphTexture || !Number.isFinite(padding) || padding < 0)
    throw new Error('Expected matrix-only instances')
  const geo = mesh.geometry
  if (!geo.boundingBox) geo.computeBoundingBox()
  // Test the three transformed half-axes against each actual mirror
  // plane. A world AABB loses this orientation and needs eight corners.
  const half = geo.boundingBox.getSize(new Vector3()).multiplyScalar(.5)
  const center = geo.boundingBox.getCenter(new Vector3())
  const matrix = new Matrix4(), point = new Vector3()
  function intersects(planes, i) {
    matrix.fromArray(data, i * 16).premultiply(mesh.matrixWorld)
    const m = matrix.elements
    point.copy(center).applyMatrix4(matrix)
    for (let k = 0; k < 6; k++) {
      const p = planes[k], {x,y,z} = p.normal
      const d = p.distanceToPoint(point) + padding + .001
      if (d >= 0) continue
      const extent = half.x*Math.abs(x*m[0]+y*m[1]+z*m[2]) +
        half.y*Math.abs(x*m[4]+y*m[5]+z*m[6]) + half.z*Math.abs(x*m[8]+y*m[9]+z*m[10])
      if (d + extent < 0) return false
    }
    return true
  }
  const attr = mesh.instanceMatrix,
    data = attr.array
  const backup = new Float32Array(data.length)
  let original, first, end
  function restore() {
    if (first < end) {
      data.set(backup.subarray(first * 16, end * 16), first * 16)
      uploadInstances(attr, first, end)
    }
    mesh.count = original
  }
  return (frustum) => {
    original = mesh.count
    first = original
    let n = 0
    for (let i = 0; i < original; i++) {
      if (!intersects(frustum.planes, i)) continue
      if (n !== i) {
        first = Math.min(first, n)
        for (let j = n * 16; j < n * 16 + 16; j++) backup[j] = data[j]
        data.copyWithin(n * 16, i * 16, i * 16 + 16)
      }
      n++
    }
    end = n
    mesh.count = n
    uploadInstances(attr, first, end)
    return restore
  }
}
