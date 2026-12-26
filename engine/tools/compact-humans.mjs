import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { MeshoptSimplifier } from 'meshoptimizer'
import { optimizeBody } from '../../tools/optimize-actors.mjs'

await MeshoptSimplifier.ready
for (const name of ['humano-m','humano-f']) {
  const path = 'engine/assets/' + name + '.gz'
  const source = JSON.parse(gunzipSync(readFileSync(path)))
  const { points, joints, weights, headCut } = source
  const count = points.length/3
  // Four coarse influences, encoded as a compact smooth scalar per joint
  // group to preserve articulation while retaining facial and finger detail.
  const lock = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    if (points[i*3+1] > headCut || Math.abs(points[i*3]) > .65) lock[i] = 1
  }
  const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(source.indices), Float32Array.from(points), 3,
    Float32Array.from(weights), 4, [0.08,0.08,0.08,0.08], lock,
    39000, 0.003, ['LockBorder']
  )
  const result = { ...source, ...(await optimizeBody({ ...source, indices: Array.from(indices) })) }
  writeFileSync(path, gzipSync(JSON.stringify(result), { level:9 }))
  console.log(name, result.points.length/3, result.indices.length/3, error)
}
