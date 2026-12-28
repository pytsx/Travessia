// Offline comparison only. Uniform grid, one point per sign-changing cube.
// Independent implementation. No external tables, renderer or runtime path.
const axis = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]
const add = (p, d, s = 1) => p.map((v, i) => v + d[i] * s)
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
const unit = (v) => v.map((x) => x / (Math.hypot(...v) || 1))
const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1])

// Minimize sum (normal . (x-hit))² + lambda ||x-centroid||².
// Cholesky of a small SPD system; project back inside the source cube.
// This is a regularized pilot, not adaptive octree/QEF simplification.
function hermite(hits, mean, p) {
  const weight = 0.025
  let a = weight,
    b = 0,
    c = 0,
    d = weight,
    e = 0,
    f = weight
  const rhs = mean.map((v) => v * weight)
  for (const { n, q } of hits) {
    const [x, y, z] = n,
      r = dot(n, q)
    a += x * x
    b += x * y
    c += x * z
    d += y * y
    e += y * z
    f += z * z
    for (let i = 0; i < 3; i++) rhs[i] += n[i] * r
  }
  const l00 = Math.sqrt(a),
    l10 = b / l00,
    l20 = c / l00,
    l11 = Math.sqrt(d - l10 * l10)
  const l21 = (e - l10 * l20) / l11,
    l22 = Math.sqrt(f - l20 * l20 - l21 * l21)
  const v0 = rhs[0] / l00,
    v1 = (rhs[1] - l10 * v0) / l11
  const z = (rhs[2] - l20 * v0 - l21 * v1) / (l22 * l22)
  const y = (v1 - l21 * z) / l11,
    x = (v0 - l10 * y - l20 * z) / l00
  return [x, y, z].map((q, i) => Math.max(p[i] + 0.0001, Math.min(p[i] + 0.9999, q)))
}

export function dual(field, qef) {
  const { dims, position } = field,
    [nx, ny, nz] = dims
  const rows = new Map(),
    nodes = new Map(),
    faces = [],
    vertices = [],
    indices = []
  const id = ([x, y, z]) => x + (nx + 1) * (y + (ny + 1) * z)
  const d = (p) => (p.some((v, i) => v < 0 || v > dims[i]) ? -256 : field.sample(...p)[0])
  function sample(p) {
    const k = id(p)
    if (!rows.has(k)) {
      const [v, m] = field.sample(...p)
      rows.set(k, { p, v, m, n: axis.map((a) => d(add(p, a, -1)) - d(add(p, a))) })
    }
    return rows.get(k)
  }
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const p = [x, y, z],
          cube = corners.map((v) => sample(add(p, v)))
        if (cube.every((a) => a.v > 0 === cube[0].v > 0)) continue
        const hits = []
        for (let i = 0; i < 8; i++)
          for (let j = 0; j < 3; j++) {
            if (i & (1 << j)) continue
            const a = cube[i],
              b = cube[i + (1 << j)]
            if (a.v > 0 === b.v > 0) continue
            const t = a.v / (a.v - b.v),
              q = add(a.p, axis[j], t)
            const n = unit(a.n.map((v, k) => v * (1 - t) + b.n[k] * t))
            hits.push({ q, n })
            if (!i) faces.push({ p, j, flip: a.v < 0, m: a.v > 0 ? a.m : b.m })
          }
        const mean = axis.map((_, k) => hits.reduce((s, h) => s + h.q[k], 0) / hits.length)
        const v = qef ? hermite(hits, mean, p) : mean
        nodes.set(id(p), vertices.length / 3)
        vertices.push(...position(...v))
      }
  const groups = []
  for (const { p, j, flip, m } of faces.sort((a, b) => a.m - b.m)) {
    const u = axis[(j + 1) % 3],
      v = axis[(j + 2) % 3]
    const points = [p, add(p, u, -1), add(add(p, u, -1), v, -1), add(p, v, -1)].map((q) => nodes.get(id(q)))
    if (points.some((i) => i === undefined)) throw Error('Missing dual vertex')
    if (flip) points.reverse()
    const [a, b, c, d] = points
    if (groups.at(-1)?.materialIndex !== m) groups.push({ start: indices.length, count: 0, materialIndex: m })
    groups.at(-1).count += 6
    indices.push(a, b, c, a, c, d)
  }
  return [{ vertices: Float32Array.from(vertices), indices: Uint32Array.from(indices), groups }]
}
