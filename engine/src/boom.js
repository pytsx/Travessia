import { clamp, nearby, queriesFor } from './physics.js'

// Segment/slab intersection in obstacle space, expanded by camera clearance.
function boxHit(o, x, y, z, dx, dy, dz, end) {
  const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0)
  let near = 0, far = end
  function slab(origin, direction, min, max) {
    if (Math.abs(direction) < 1e-9) return origin >= min && origin <= max
    const a = (min - origin) / direction, b = (max - origin) / direction
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
    return near <= far
  }
  const u = o.halfX + 0.23, v = o.halfZ + 0.23
  return slab(x*c - z*s, dx*c - dz*s, -u, u) &&
    slab(x*s + z*c, dx*s + dz*c, -v, v) &&
    slab(y, dy, (o.bottom ?? -Infinity) - 0.23, (o.top ?? Infinity) + 0.23) ? near : end
}

// Sweep the camera from the eyes, never from the previous camera position.
// Solid footprints also cover the trunks and the gate posts.
export function sweepCamera(p, eye, obstacles, height, dx, dy, dz) {
  const provider = queriesFor(obstacles)
  let end = provider?.sweep(p, eye, dx, dy, dz) ?? 1
  const planar = dx * dx + dz * dz
  if (!provider)
    for (const o of nearby(obstacles, p, Math.max(Math.abs(dx), Math.abs(dz)) + 0.23)) {
      if (o.stepHeight && eye + Math.min(0, dy) > o.y + o.stepHeight + 0.26) continue
      if (o.halfX && o.halfZ) {
        end = boxHit(o, p.x - o.x, eye, p.z - o.z, dx, dy, dz, end)
        continue
      }
      if (eye + Math.min(0, dy) > o.top + 0.23 || eye + Math.max(0, dy) < o.bottom - 0.23) continue
      const x = p.x - o.x,
        z = p.z - o.z,
        r = o.r + 0.23
      if (Math.abs(x) > Math.abs(dx) + r || Math.abs(z) > Math.abs(dz) + r) continue
      const b = x * dx + z * dz
      if (b >= 0 || !planar) continue
      const disc = b * b - planar * (x * x + z * z - r * r)
      if (disc >= 0) end = Math.min(end, clamp((-b - Math.sqrt(disc)) / planar, 0, 1))
    }
  const n = Math.ceil((Math.hypot(dx, dy, dz) * end) / 0.1)
  for (let j = 1; j <= n; j++) {
    const f = (end * j) / n,
      x = p.x + dx * f,
      z = p.z + dz * f
    const floor = height(x, z)
    if (eye + dy * f < floor + 0.26) return (end * (j - 1)) / n
  }
  return end
}
