// Offline inspection of actual arrays. Weld by exact float coordinates,
// never by an epsilon that could hide cracks or duplicated faces.
import { createHash } from 'node:crypto'

export function hash(...data) {
  const h = createHash('sha256')
  for (const part of data) h.update(ArrayBuffer.isView(part) ? part : JSON.stringify(part))
  return h.digest('hex')
}
export const meshes = (f) => f.keys.map((k) => f.mesh(k))
export const physical = (f) => {
  const points = []
  for (let z = 0; z <= f.dims[2]; z++)
    for (let y = 0; y <= f.dims[1]; y++)
      for (let x = 0; x <= f.dims[0]; x++) points.push(...f.sample(x, y, z))
  const { recipeKey, deltas, carried } = f.snapshot()
  return hash(recipeKey, deltas, carried, Int16Array.from(points))
}
export const meshHash = (data) =>
  hash(...data.flatMap((m) => [m.vertices, m.normals, m.uv, m.indices, m.groups]))
export const collisionHash = (data) => hash(...data.flatMap((m) => [m.vertices, m.indices]))

export function topology(data) {
  const edges = new Map(),
    vertices = new Map(),
    normals = new Map(),
    groups = new Set()
  let volume = 0,
    degenerate = 0,
    triangles = 0,
    inconsistentNormals = 0,
    repeated = 0
  const faces = new Set(),
    valence = new Map()
  for (const m of data) {
    for (const group of m.groups ?? []) groups.add(group.materialIndex)
    for (let i = 0; i < m.indices.length; i += 3) {
      const points = [],
        ids = []
      for (let j = i; j < i + 3; j++) {
        const k = 3 * m.indices[j],
          p = Array.from(m.vertices.subarray(k, k + 3))
        if (p.length !== 3 || !p.every(Number.isFinite)) throw Error('Invalid vertex')
        const key = p.join(',')
        if (!vertices.has(key)) vertices.set(key, vertices.size)
        ids.push(vertices.get(key))
        points.push(p)
        if (m.normals) {
          const n = Array.from(m.normals.subarray(k, k + 3))
          if (Math.abs(Math.hypot(...n) - 1) > 1e-5 || !n.every(Number.isFinite))
            throw Error('Invalid normal')
          if (normals.has(key) && normals.get(key) !== n.join(',')) inconsistentNormals++
          normals.set(key, n.join(','))
        }
      }
      const [a, b, c] = points
      const u = b.map((v, j) => v - a[j]),
        v = c.map((v, j) => v - a[j])
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      if (!(Math.hypot(...n) > 0)) degenerate++
      volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6
      const face = [...ids].sort((a, b) => a - b).join(',')
      if (faces.has(face)) repeated++
      faces.add(face)
      triangles++
      for (let j = 0; j < 3; j++) {
        const a = ids[j],
          b = ids[(j + 1) % 3],
          edge = a < b ? a + ',' + b : b + ',' + a
        edges.set(edge, (edges.get(edge) ?? 0) + (a < b ? 1 : -1))
        valence.set(edge, (valence.get(edge) ?? 0) + 1)
      }
    }
  }
  return {
    triangles,
    vertices: vertices.size,
    volumeM3: volume,
    degenerate,
    repeated,
    inconsistentNormals,
    boundary: [...valence.values()].filter((n) => n === 1).length,
    nonManifold: [...valence.values()].filter((n) => n > 2).length,
    unbalanced: [...edges.values()].filter((n) => n !== 0).length,
    euler: vertices.size - edges.size + triangles,
    materials: [...groups].sort(),
  }
}

export function stock(f) {
  const account = new Map(),
    ids = new Set()
  function count(row) {
    if (ids.has(row.home)) throw Error('Duplicate material identity')
    ids.add(row.home)
    const entry = account.get(row.material) ?? { count: 0, massKg: 0, volumeM3: 0 }
    entry.count++
    entry.massKg += row.massKg
    entry.volumeM3 += row.volumeM3
    account.set(row.material, entry)
  }
  for (let z = 1; z < f.dims[2]; z++)
    for (let y = 1; y < f.dims[1]; y++)
      for (let x = 1; x < f.dims[0]; x++) {
        const row = f.cells.read([x, y, z])
        if (row.occupied !== f.sample(x, y, z)[0] > 0) throw Error('Sign mismatch')
        if (row.occupied) count(row)
      }
  for (const r of f.cells.carried()) count(r)
  return { materials: Object.fromEntries(account), identity: hash([...ids].sort((a, b) => a - b)) }
}
