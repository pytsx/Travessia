import { angle, clamp, dist, turn, nearby, blocked, moveBody } from './physics.js'
import { rotateView, moveRelative } from './look.js'
const ease = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt)

// Orbit is a visual offset. Movement, interactions and projectiles keep their heading.
export class PlayerView {
  constructor() {
    this.side = 1
    this.reset()
  }
  reset() {
    this.yaw = this.pitch = this.zoom = this.stride = 0
    this.shoulder = this.side
    this.free = this.aim = false
  }
  look(body, dx, dy) {
    if (!this.free) {
      const gain = this.aim ? 0.46 : 1
      rotateView(body, dx * gain, dy * gain)
      return
    }
    this.yaw += dx
    this.pitch = clamp(body.pitch + this.pitch + dy, -1.49, 1.49) - body.pitch
  }
  update(dt, free, aim) {
    this.aim = !!aim
    if (!free || aim) {
      if (this.free) this.yaw = turn(0, this.yaw)
      this.yaw = ease(this.yaw, 0, 14, dt)
      this.pitch = ease(this.pitch, 0, 14, dt)
    }
    this.free = !!free && !aim
    this.zoom = ease(this.zoom, +this.aim, 15, dt)
    this.shoulder = ease(this.shoulder, this.side, 14, dt)
  }
  // When looking over the chest, follow the forward lean of the running
  // pose without transmitting individual footfalls to the camera.
  eyeOffset(pitch, speed, dt) {
    this.stride = ease(this.stride, clamp((speed - 1) / 3.2, 0, 1), 6, dt)
    const down = clamp((-pitch - 0.65) / 0.84, 0, 1)
    return Math.max(0, -pitch) * 0.238 + down * down * (3 - 2 * down) * (0.035 + 0.12 * this.stride)
  }
  distance(speed) {
    return 3.36 + clamp(speed - 3, 0, 5) * 0.16 - this.zoom * 1.65
  }
}

export function locomotion(
  body,
  x,
  z,
  speed,
  dt,
  { air = false, slippery = false, weight = 1 } = {},
) {
  const s = Math.sin(body.yaw),
    c = Math.cos(body.yaw)
  const reversing = body.vx * (x * c + z * s) + body.vz * (x * s - z * c) < 0
  const response = slippery ? 3 : air ? 4 : !x && !z ? 12 : reversing ? 17 : 10
  moveRelative(body, x, z, speed, response / weight, dt)
  if (!x && !z && Math.hypot(body.vx, body.vz) < 0.02) body.vx = body.vz = 0
}

// Low solid footprints act as stair treads. Keep the simulation on the
// support surface while the view catches up with small height changes.
export function supportHeight(obstacles, body, maxStep = 0.42) {
  let top = 0
  for (const o of nearby(obstacles, body)) {
    if (o.stepHeight > 0 && o.stepHeight <= maxStep && dist(body, o) < o.r + body.r * 0.45)
      top = Math.max(top, o.stepHeight)
  }
  return top
}
export function terrainPace(body, field, x, z) {
  const s = Math.sin(body.yaw),
    c = Math.cos(body.yaw)
  const rise =
    field.height(body.x + 0.45 * (x * c + z * s), body.z + 0.45 * (x * s - z * c)) -
    field.height(body.x, body.z)
  return clamp(1 - rise * 0.85, 0.58, 1.06)
}
export function focus(body, choices, { radius = 3, priority, accept = () => true } = {}) {
  let best,
    score = Infinity
  for (const o of choices) {
    const d = dist(body, o)
    if (d > radius || !accept(o)) continue
    if (o === priority) return o
    const cost = d + 0.85 * Math.abs(turn(body.yaw, angle(body, o)))
    if (cost < score) {
      best = o
      score = cost
    }
  }
  return best
}

export class Mount {
  constructor(vehicle) {
    this.vehicle = vehicle
    this.rider = null
  }
  enter(body, range = 3) {
    if (this.rider || dist(body, this.vehicle) > range) return false
    this.rider = body
    body.vx = body.vy = body.vz = body.moving = 0
    return true
  }
  leave(points, obstacles, allowed = () => true) {
    const body = this.rider
    if (!body) return false
    const spot = points.find((p) => allowed(p) && !blocked(obstacles, p, p, body.r))
    if (!spot) return false
    Object.assign(body, { x: spot.x, z: spot.z, y: 0, vy: 0, vx: 0, vz: 0 })
    this.rider = null
    return true
  }
}

// Body.y is relative to terrain. Integrate flight in world coordinates so
// crossing a slope cannot raise the jump or snap it to the next surface.
export function stepCharacter(body, field, solids, bounds, dt, jump = false) {
  if (!(dt > 0)) return
  const x = body.x,
    z = body.z
  const feet = field.height(x, z) + body.y
  const grounded = body.grounded ?? body.y === 0
  if (jump && grounded) body.vy = 5.2
  const walking = grounded && body.vy <= 0
  const clearance = 1.8
  const step = walking ? 0.28 : 0
  const walls = solids.filter(
    (o) => feet + clearance > o.bottom && feet + (o.walkable ? step : 0) < o.top - 1e-6,
  )
  moveBody(walls, body, body.vx * dt, body.vz * dt, bounds)
  const ground = field.height(body.x, body.z)
  let floor = ground,
    ceiling = Infinity
  for (const o of solids) {
    if (dist(body, o) >= body.r + o.r) continue
    if (o.walkable && o.top <= feet + step + 1e-6) floor = Math.max(floor, o.top)
    if (o.bottom >= feet + clearance - 1e-6) ceiling = Math.min(ceiling, o.bottom - clearance)
  }
  body.vy -= 9.81 * dt
  let height = feet + body.vy * dt
  if (height > ceiling) {
    height = ceiling
    body.vy = 0
  }
  body.grounded = height <= floor || (walking && feet - floor <= 0.14)
  if (body.grounded) {
    height = floor
    body.vy = 0
  }
  body.y = height - ground
  body.support = floor - ground
  body.moving = Math.hypot(body.x - x, body.z - z) / dt
  if (body.moving > 0.01) body.travel = Math.atan2(body.x - x, z - body.z)
}
