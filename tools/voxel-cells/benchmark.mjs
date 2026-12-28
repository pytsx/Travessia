// Run from the repository root. Timings are local wall clock CPU paths, not FPS.
import { writeFileSync, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import * as T from '@travessia/engine/three'
import { createVoxelField, createVoxelScene, voxelCellRecipe } from '@travessia/engine/voxel-world'
import { prepareCharacters, characterWorld } from '@travessia/engine/character-controller'
import { createTerrainPortGroup, rigidWorld } from '@travessia/engine/rigid-bodies'
import { materialCatalogue as catalogue } from '@travessia/engine/material-catalogue'
import { surfacePool } from '@travessia/engine/pbr-surfaces'
import { bakeSelvaVoxelProof } from '../../games/divina-comedia/src/selva-voxel-source.js'
import { terrain, recipe } from '../../examples/voxel-cells/terrain.js'
import { meshes, topology, physical, stock, meshHash, collisionHash } from './measure.mjs'
import { dual } from './dual.mjs'
await prepareCharacters()
const rounds = Number(process.argv[2] ?? 100)
const edits = { dig: [16, 8, 8], fill: [13, 8, 8] }
const request = (mode, legacy, revision = 0, center = edits[mode]) => ({
  revision,
  mode,
  workBudget: 1e6,
  center,
  ...(legacy ? { radius: 1, material: 0 } : mode === 'fill' ? { ticket: 1 } : {}),
})
const percentile = (list) => {
  const a = [...list].sort((a, b) => a - b)
  return Object.fromEntries(
    [50, 95, 99].map((p) => ['p' + p, +a[Math.ceil((p * a.length) / 100) - 1].toFixed(3)]),
  )
}
function describe(f) {
  const data = meshes(f),
    numbers = topology(data)
  const inventory = stock(f)
  const counted = Object.values(inventory.materials).reduce((n, m) => n + m.volumeM3, 0)
  const transported = f.cells.carried().reduce((n, c) => n + c.volumeM3, 0)
  return {
    ...numbers,
    terrainM3: counted - transported,
    carriedM3: transported,
    errorPct: 100 * (numbers.volumeM3 / (counted - transported) - 1),
    inventory,
    physical: physical(f),
    mesh: meshHash(data),
    collision: collisionHash(data),
    snapshotBytes: Buffer.byteLength(JSON.stringify(f.snapshot())),
  }
}
const f = createVoxelField(recipe)
const original = describe(f)
f.prepare(request('dig', false)).commit()
const cut = describe(f)
const restored = createVoxelField(recipe, JSON.parse(JSON.stringify(f.snapshot())))
restored.prepare(request('fill', false, 1, edits.dig)).commit()
const back = describe(restored)
f.prepare(request('fill', false, 1)).commit()
const moved = describe(f)
const algorithms = {
  tetra: meshes,
  surfaceNets: (field) => dual(field, false),
  dualQef: (field) => dual(field, true),
}
// Ray sampling of the upper surface, away from the protected outer skirt.
// Adjacent face normals quantify high-angle geological transitions.
function form(data) {
  const normals = new Map(),
    heights = new Map()
  let sharp = 0,
    adjacent = 0
  for (const m of data)
    for (let i = 0; i < m.indices.length; i += 3) {
      const t = [0, 1, 2].map((j) => new T.Vector3().fromArray(m.vertices, 3 * m.indices[i + j]))
      const n = T.Triangle.getNormal(...t, new T.Vector3())
      for (let j = 0; j < 3; j++) {
        const k = [t[j].toArray().join(','), t[(j + 1) % 3].toArray().join(',')].sort().join('/')
        if (normals.has(k)) {
          adjacent++
          if (n.dot(normals.get(k)) < Math.SQRT1_2) sharp++
        }
        normals.set(k, n)
      }
      if (n.y <= 0) continue
      const xs = t.map((v) => v.x),
        zs = t.map((v) => v.z)
      for (
        let ix = Math.max(-40, Math.ceil(Math.min(...xs) * 8));
        ix <= Math.min(40, Math.max(...xs) * 8);
        ix++
      )
        for (
          let iz = Math.max(-24, Math.ceil(Math.min(...zs) * 8));
          iz <= Math.min(24, Math.max(...zs) * 8);
          iz++
        ) {
          const ray = new T.Ray(new T.Vector3(ix / 8, 10, iz / 8), new T.Vector3(0, -1, 0))
          const hit = ray.intersectTriangle(...t, false, new T.Vector3()),
            key = ix + ',' + iz
          if (hit) heights.set(key, Math.max(hit.y, heights.get(key) ?? -Infinity))
        }
    }
  return { sharp, adjacent, heights }
}
function selvaError() {
  const proof = bakeSelvaVoxelProof({ fine: true, natural: true })
  const a = createVoxelField(proof.recipe),
    b = createVoxelField(voxelCellRecipe(proof.recipe))
  const first = meshes(a),
    next = meshes(b),
    { heights } = form(next)
  const errors = [...heights].map(([key, y]) => {
    const [u, v] = key.split(',').map(Number)
    const [x, height, z] = proof.transform.toSource([u / 8, y, v / 8])
    return Math.abs(height - proof.original.field.bed(x, z))
  })
  return {
    points: errors.length,
    meanM: errors.reduce((s, e) => s + e, 0) / errors.length,
    maxM: Math.max(...errors),
    percentileMm: percentile(errors.map((e) => 1000 * e)),
    legacy: meshHash(first),
    adopted: meshHash(next),
  }
}
const selva = selvaError()
const initial = createVoxelField(recipe),
  reference = form(meshes(initial))
const ambiguous = createVoxelField(recipe)
for (const p of [
  [4, 4, 4],
  [5, 5, 4],
])
  ambiguous.prepare(request('dig', false, ambiguous.revision, p)).commit()
const study = {}
for (const [name, build] of Object.entries(algorithms)) {
  const data = build(initial),
    { sharp, adjacent, heights } = form(data)
  const error = [...reference.heights].flatMap(([k, v]) =>
    heights.has(k) ? [Math.abs(v - heights.get(k))] : [],
  )
  study[name] = {
    ...topology(data),
    edgesAbove45: sharp,
    adjacent,
    points: error.length,
    maxHeightErrorM: Math.max(...error),
    meanHeightErrorM: error.reduce((n, x) => n + x, 0) / error.length,
    positionIndexBytes: data.reduce((n, m) => n + m.vertices.byteLength + m.indices.byteLength, 0),
    checkerboard: topology(build(ambiguous)),
    moved: topology(build(f)),
    measurements: [],
  }
}
const datum = { step: 0.5, resolution: 24, height: () => 0 }
const kcc = characterWorld(datum, { streamedTerrain: true }),
  rigid = rigidWorld(datum, { streamedTerrain: true })
const physics = createTerrainPortGroup([kcc, rigid]),
  scene = new T.Scene(),
  pool = surfacePool()
const leases = terrain.materials.map((id) => pool.acquire(catalogue[id].recipe, 0))
const native = { A: { mount: [], dig: [], fill: [] }, B: { mount: [], dig: [], fill: [] } }
function run(label, timed) {
  const legacy = label === 'A',
    row = native[label],
    start = performance.now()
  const w = createVoxelScene({
    recipe: legacy ? terrain : recipe,
    scene,
    physics,
    pool,
    admitEdit: () => true,
    homogeneousTerrainMaterials: true,
  })
  const mounted = performance.now()
  const stats = () => ({
    triangles: w.stats.triangles,
    geometryBytes: w.stats.geometryBytes,
    colliders: physics.terrainCount,
    groups: scene.children[0].children.reduce((a, r) => a + r.geometry.groups.length, 0),
    snapshotBytes: Buffer.byteLength(JSON.stringify(w.snapshot())),
  })
  const begin = stats()
  const a = performance.now(),
    r = w.edit(request('dig', legacy)),
    b = performance.now()
  const afterDig = stats()
  const c = performance.now(),
    s = w.edit(request('fill', legacy, 1)),
    d = performance.now()
  if (r.status !== 'committed' || s.status !== 'committed') throw Error('Incomplete measurement')
  if (timed) {
    row.mount.push(mounted - start)
    row.dig.push(b - a)
    row.fill.push(d - c)
    row.initial = begin
    row.afterDig = afterDig
    row.afterFill = stats()
    row.dirty = [r.dirty.length, s.dirty.length]
    row.changed = [r.changed, s.changed]
  }
  w.dispose()
}
for (let i = -5; i < rounds; i++) {
  const order = Object.keys(algorithms)
  for (let j = 0; j < 3; j++) {
    const name = order[(i + j + 6) % 3]
    const t = performance.now()
    algorithms[name](initial)
    const elapsed = performance.now() - t
    if (i >= 0) study[name].measurements.push(elapsed)
  }
  for (const label of i % 2 ? ['A', 'B'] : ['B', 'A']) run(label, i >= 0)
}
const textureBytes = pool.stats.bytes
for (const l of leases) l.release()
pool.dispose()
physics.dispose()
rigid.dispose()
kcc.dispose()
for (const algo of Object.values(study)) {
  algo.cpuMs = percentile(algo.measurements)
  delete algo.measurements
}
for (const row of Object.values(native))
  for (const key of ['mount', 'dig', 'fill']) row[key] = percentile(row[key])
const results = {
  node: process.version,
  platform: process.platform,
  cpu: cpus()[0].model,
  rounds,
  edits,
  textureBytes,
  selva,
  original,
  cut,
  back,
  moved,
  study,
  native,
}
mkdirSync('dist', { recursive: true })
writeFileSync('dist/voxel-cells.json', JSON.stringify(results, null, 2) + '\n')
console.log(JSON.stringify({ study, native, textureBytes }, null, 2))
