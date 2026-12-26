import { MeshoptEncoder } from 'meshoptimizer'
import { readFile } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'

// The body format has no per-face state. Keep each oriented triangle intact
// and apply the same fetch remap to every vertex attribute, never to bones.
export async function optimizeBody(source) {
  await MeshoptEncoder.ready
  const { rig, points, joints, weights, indices } = source
  const count = points.length / 3
  if (
    !Number.isInteger(count) ||
    !count ||
    joints.length !== count * 4 ||
    weights.length !== count * 4 ||
    !indices.length ||
    indices.length % 3 ||
    indices.some((i) => !Number.isInteger(i) || i < 0 || i >= count)
  )
    throw new Error('Invalid body mesh')
  const order = Uint32Array.from(indices)
  const [remap, used] = MeshoptEncoder.reorderMesh(order, true, false)
  function reorder(values, stride) {
    const out = new Array(used * stride)
    for (let i = 0; i < remap.length; i++) {
      const dest = remap[i]
      if (dest >= used) continue
      for (let j = 0; j < stride; j++) out[dest * stride + j] = values[i * stride + j]
    }
    return out
  }
  return {
    rig,
    normals: reorder(source.normals, 3),
    eyes: source.eyes, brows: source.brows, headCut: source.headCut,
    points: reorder(points, 3),
    joints: reorder(joints, 4),
    weights: reorder(weights, 4),
    indices: Array.from(order),
  }
}

const bodies = new Map()
export const actorMeshes = {
  name: 'actor-meshes',
  setup(build) {
    build.onLoad({ filter: /humano-[mf]\.gz$/ }, async ({ path }) => {
      if (
        path !== resolve('engine/assets/humano-m.gz') &&
        path !== resolve('engine/assets/humano-f.gz')
      )
        return
      if (!bodies.has(path)) {
        const body = JSON.parse(gunzipSync(await readFile(path)))
        bodies.set(path, gzipSync(JSON.stringify(await optimizeBody(body)), { level: 9 }))
      }
      return { contents: bodies.get(path), loader: 'binary' }
    })
  },
}
