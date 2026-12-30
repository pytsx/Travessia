// Local conforming edge bisection. An integer key at twice the resolution
// denotes a midpoint. Its value and split order depend only on global IDs,
// so both sides of every shared face make the same decision.
const offsets = []
for (let z = -2; z <= 2; z++)
  for (let y = -2; y <= 2; y++)
    for (let x = -2; x <= 2; x++) {
      const k = x * x + y * y + z * z
      if (k > 0 && k <= 6 && k !== 4) offsets.push([x, y, z, k])
    }
export function refineCellEdges(state, address, base, chunk, size, grades) {
  if (!state.size) return null
  const width = 2 * base.dims[0] + 1,
    plane = width * (2 * base.dims[1] + 1)
  const index = (x, y, z) => x + y * width + z * plane
  const near = new Map(),
    lo = chunk.map((c) => c * size - 1)
  for (let z = lo[2]; z <= lo[2] + size + 2; z++)
    for (let y = lo[1]; y <= lo[1] + size + 2; y++)
      for (let x = lo[0]; x <= lo[0] + size + 2; x++) {
        if (x < 1 || x >= base.dims[0] || y < 1 || y >= base.dims[1] || z < 1 || z >= base.dims[2]) continue
        const id = address([x, y, z]),
          home = state.get(id)
        if (home === undefined) continue
        for (const [i, j, l, k] of offsets) {
          const key = index(2 * x + i, 2 * y + j, 2 * z + l),
            prev = near.get(key)
          if (!prev || prev.k > k || (prev.k === k && id < prev.id)) {
            const side = home === null ? -1 : 1
            near.set(key, {
              id,
              k,
              side,
              d: side * (144 - Math.round(128 * Math.sqrt(k))),
              n: [i, j, l].map((v) => (side * v * 512) / Math.sqrt(k)),
            })
          }
        }
      }
  if (!near.size) return null
  return (rows, original) => {
    if (rows.every((v) => v.d > 0 === rows[0].d > 0)) return original
    const ids = rows.map((row) => address(row.p)),
      edges = new Map()
    for (const tet of original)
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 4; j++) {
          let a = tet[i],
            b = tet[j]
          if (ids[a] > ids[b]) [a, b] = [b, a]
          if (edges.has(a * 8 + b)) continue
          const mid = rows[a].p.map((v, t) => v + rows[b].p[t])
          let edit = near.get(index(...mid))
          if (!edit && grades?.midpoint(rows[a].p,rows[b].p)!=null)
            edit={side:-1,d:0,n:[0,1,0]}
          if (!edit) continue
          const length = mid.reduce((s, x) => s + (x % 2), 0)
          edges.set(a * 8 + b, { a, b, edit, length, p: mid.map((x) => x / 2) })
        }
    const sorted = [...edges.values()].sort(
      (u, v) => v.length - u.length || ids[u.a] - ids[v.a] || ids[u.b] - ids[v.b],
    )
    let tets = original
    for (const { a, b, edit, p } of sorted) {
      const left = rows[a],
        right = rows[b]
      const source = (base.sample(...left.p)[0] + base.sample(...right.p)[0]) / 2
      const sameSign = left.d > 0 === right.d > 0
      // Compact smooth union/difference in signed units. Blend only the
      // scalar surface and its gradient. Occupancy stays with the two IDs.
      const band = 128
      const h = Math.max(0, Math.min(1, 0.5 + (0.5 * edit.side * (source - edit.d)) / band))
      let d = Math.round(source * h + edit.d * (1 - h) + edit.side * band * h * (1 - h)) || edit.side
      const grade=grades?.midpoint(left.p,right.p)
      if(grade!=null)d=(grade-p[1])*256||-1
      else if(grades?.near(left.p[0],left.p[2])||grades?.near(right.p[0],right.p[2]))d=(left.d+right.d)*.5||-1
      let n = left.n.map((v, i) => (v + right.n[i]) * 0.5 * h + edit.n[i] * (1 - h))
      // The ungraded brush may not introduce a sign island on a uniform edge.
      // Grade midpoints instead sample the same continuous run on both sides.
      if (grade==null && ((sameSign && d > 0 !== left.d > 0) || (state.has(ids[a]) && state.has(ids[b])))) {
        d = (left.d + right.d) / 2 || Math.sign(left.d)
        n = left.n.map((v, i) => (v + right.n[i]) / 2)
      }
      const m = rows.push({ p, d, n, mat: left.d > 0 ? left.mat : right.mat }) - 1
      const next = []
      for (const tet of tets) {
        if (tet.includes(a) && tet.includes(b)) {
          next.push(
            tet.map((i) => (i === a ? m : i)),
            tet.map((i) => (i === b ? m : i)),
          )
        } else next.push(tet)
      }
      tets = next
    }
    return tets
  }
}
