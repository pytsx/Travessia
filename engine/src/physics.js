export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)
export const angle = (a, b) => Math.atan2(b.x - a.x, a.z - b.z)
export const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const ground = (field, x, z) => field.height?.(x, z) ?? 0
export function random(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}
// Expanded cells contain every candidate for a short segment starting
// inside them. Preserve insertion order for the sliding collision solver.
const index = new WeakMap()
const queries = new WeakMap()
export function bindQueries(obstacles, provider) {
  const previous = queries.get(obstacles)
  if (previous === provider) return
  previous?.dispose()
  if (provider) queries.set(obstacles, provider)
  else queries.delete(obstacles)
}
export const queriesFor = (obstacles) => queries.get(obstacles)
export function indexObstacles(obs, extent = 64) {
  if (!Number.isFinite(extent) || extent <= 0) throw new RangeError('Invalid index extent')
  const grid = (margin, size) => {
    const width = Math.ceil((extent * 2) / size)
    const cells = Array.from({ length: width * width }, () => [])
    for (const o of obs) {
      const pad = o.r + margin
      for (
        let z = Math.max(0, Math.floor((o.z - pad + extent) / size));
        z <= Math.min(width - 1, Math.floor((o.z + pad + extent) / size));
        z++
      ) {
        for (
          let x = Math.max(0, Math.floor((o.x - pad + extent) / size));
          x <= Math.min(width - 1, Math.floor((o.x + pad + extent) / size));
          x++
        )
          cells[z * width + x].push(o)
      }
    }
    return { cells, width, size }
  }
  bindQueries(obs, null)
  index.set(obs, { extent, small: grid(1.5, 4), medium: grid(5, 4), large: grid(16, 8) })
}
export function nearby(obs, p, r = 1.5) {
  const grids = index.get(obs)
  if (!grids || Math.abs(p.x) >= grids.extent || Math.abs(p.z) >= grids.extent || r > 16) return obs
  const { cells, width, size } = r > 5 ? grids.large : r > 1.5 ? grids.medium : grids.small
  return cells[
    Math.floor((p.z + grids.extent) / size) * width + Math.floor((p.x + grids.extent) / size)
  ]
}
// Circular footprints, swept substeps and tangential sliding along contact normals.
export function moveBody(obstacles, b, dx, dz, bounds) {
  const provider = queries.get(obstacles)
  if (provider && (dx || dz)) return provider.move(b, dx, dz, bounds)
  const steps =
      dx * dx + dz * dz <= 0.22 * 0.22 ? 1 : Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.22),
    r = b.r
  for (let j = 0; j < steps; j++) {
    b.x += dx / steps
    b.z += dz / steps
    for (const o of nearby(obstacles, b, r)) {
      if (o.stepHeight > 0 && o.stepHeight <= (b.stepHeight || 0)) continue
      if (Math.abs(b.x - o.x) > o.r + r || Math.abs(b.z - o.z) > o.r + r) continue
      const d = dist(b, o)
      if (d >= r + o.r) continue
      const overlap = r + o.r - d
      b.x += d ? ((b.x - o.x) * overlap) / d : overlap
      b.z += d ? ((b.z - o.z) * overlap) / d : 0
    }
    b.z = clamp(b.z, -bounds.z + r, bounds.z - r)
    const edge = bounds.x - r
    b.x = clamp(b.x, -edge, edge)
  }
}
export function blocked(obs, a, b, r = 0.06) {
  const x = b.x - a.x,
    z = b.z - a.z
  const candidates = nearby(obs, a, Math.max(Math.abs(x), Math.abs(z)) + r)
  const denom = x * x + z * z || 1
  for (const o of candidates) {
    const t = clamp(((o.x - a.x) * x + (o.z - a.z) * z) / denom, 0, 1)
    if ((a.x + x * t - o.x) ** 2 + (a.z + z * t - o.z) ** 2 < (o.r + r) ** 2) return true
  }
  return false
}

export function gravity(a, dt, acceleration = 9.81) {
  a.vy -= acceleration * dt
  a.y = Math.max(0, a.y + a.vy * dt)
  if (!a.y) a.vy = 0
}
export function adjustElevation(a, field, fromX, fromZ) {
  const drop = field.height(fromX, fromZ) - field.height(a.x, a.z)
  if (a.y > 0 || drop > 0.26) a.y = Math.max(0, a.y + drop)
}
const mix = (a, b, t) => a + (b - a) * t
function ease(t) {
  t = Math.min(1, Math.max(0, t))
  return t * t * (3 - 2 * t)
}
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
export function noise(seed) {
  function lattice(x, z) {
    let v = seed ^ Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801)
    v = Math.imul(v ^ (v >>> 16), 0x7feb352d)
    v = Math.imul(v ^ (v >>> 15), 0x846ca68b)
    return ((v ^ (v >>> 16)) >>> 0) / 2147483648 - 1
  }
  return (x, z) => {
    const i = Math.floor(x),
      j = Math.floor(z),
      u = ease(x - i),
      v = ease(z - j)
    return mix(
      mix(lattice(i, j), lattice(i + 1, j), u),
      mix(lattice(i, j + 1), lattice(i + 1, j + 1), u),
      v,
    )
  }
}

// Resolve against an oriented capsule. halfLine measures the centre segment,
// clearance includes both the capsule radius and the moving body's radius.
export function separateCapsule(p, body, halfLine, clearance) {
  const s = Math.sin(body.yaw),
    c = Math.cos(body.yaw)
  const axial = clamp((p.x - body.x) * s - (p.z - body.z) * c, -halfLine, halfLine)
  const u = p.x - body.x - axial * s,
    v = p.z - body.z + axial * c
  const distance = Math.hypot(u, v)
  if (distance >= clearance) return false
  p.x += (distance > 1e-5 ? u / distance : c) * (clearance - distance)
  p.z += (distance > 1e-5 ? v / distance : s) * (clearance - distance)
  return true
}
