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
