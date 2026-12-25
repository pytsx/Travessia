import { clamp, nearby } from './mundo.js'

// Sweep the camera from the eyes, never from the previous camera position.
// Solid footprints also cover the trunks and the gate posts.
export function boom(game, dx, dy, dz) {
  const { p, field, obstacles } = game,
    eye = game.eye(p)
  let end = 1
  const planar = dx * dx + dz * dz
  for (const o of nearby(obstacles, p, Math.max(Math.abs(dx), Math.abs(dz)) + 0.23)) {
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
    const floor = Math.max(field.height(x, z), field.depth(x, z) > 0 ? field.surface(x) : -Infinity)
    if (eye + dy * f < floor + 0.26) return (end * (j - 1)) / n
  }
  return end
}
