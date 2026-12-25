import { Box3, Matrix4 } from 'three'
// A skipped pass may leave pending writes. Three clears the range on upload.
export function uploadInstances(attr, first, end) {
  if (end <= first) return
  for (const { start, count } of attr.updateRanges) {
    first = Math.min(first, start / 16)
    end = Math.max(end, (start + count) / 16)
  }
  attr.clearUpdateRanges()
  attr.addUpdateRange(first * 16, (end - first) * 16)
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
  const box = new Box3(),
    matrix = new Matrix4()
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
      matrix.fromArray(data, i * 16)
      box
        .copy(geo.boundingBox)
        .applyMatrix4(matrix)
        .expandByScalar(padding + 0.001)
      if (!frustum.intersectsBox(box)) continue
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
