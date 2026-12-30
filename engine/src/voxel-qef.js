// Minimize sum (normal . (x-hit))² + lambda ||x-centroid||².
// Cholesky of a small SPD system; project back inside the source cube.
// This is a regularized pilot, not adaptive octree/QEF simplification.
export function hermite(hits, mean, p, epsilon=.0001) {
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
      r = x*q[0]+y*q[1]+z*q[2]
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
  return [x, y, z].map((q, i) => Math.max(p[i] + epsilon, Math.min(p[i] + 1-epsilon, q)))
}
