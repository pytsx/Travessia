import { clamp, dist } from './physics.js'
import { heldItems } from './items.js'

// Signed speed in m/s. Positive yaw turns +Z towards +X.
export function drive(
  body,
  throttle,
  steer,
  brake,
  dt,
  { maxSpeed = 42, reverse = 9, acceleration = 12, drag = 4, braking = 29, steering = 1.7 } = {},
) {
  const v = body.speed
  if (brake || !throttle)
    body.speed = Math.sign(v) * Math.max(0, Math.abs(v) - dt * (brake ? braking : drag))
  else
    body.speed = clamp(
      v + throttle * dt * (throttle * v < 0 ? braking : acceleration),
      -reverse,
      maxSpeed,
    )
  body.yaw += steer * dt * steering * clamp(body.speed / 5, -1, 1)
  return { x: Math.sin(body.yaw) * body.speed * dt, z: Math.cos(body.yaw) * body.speed * dt }
}

// Axis sliding against a caller-supplied occupancy query, including thin walls.
export function slide(body, dx, dz, occupied) {
  const steps = Math.ceil(Math.hypot(dx, dz) / body.r)
  let hit = false
  for (let i = 0; i < steps; i++) {
    const x = body.x + dx / steps,
      z = body.z + dz / steps
    if (dx && occupied(x, body.z, body.r)) hit = true
    else body.x = x
    if (dz && occupied(body.x, z, body.r)) hit = true
    else body.z = z
  }
  return hit
}

export function approachPoint(body, goal, distance) {
  const d = dist(body, goal)
  if (d) {
    body.yaw = Math.atan2(goal.x - body.x, goal.z - body.z)
    const fraction = Math.min(1, distance / d)
    body.x += (goal.x - body.x) * fraction
    body.z += (goal.z - body.z) * fraction
  }
  return d <= distance
}

export function humanoidBody({ x = 0, y = 0, z = 0, yaw = 0, r = 0.36 } = {}) {
  return { x, y, z, yaw, r, moving: 0, vx: 0, vy: 0, vz: 0, items: heldItems() }
}

// Feed the measured contact-constrained motion to the same gait used by the rig.
export function moveHumanoid(body, forward, strafe, speed, dt, occupied) {
  const x = body.x,
    z = body.z
  const sin = Math.sin(body.yaw),
    cos = Math.cos(body.yaw)
  const distance = (speed * dt) / Math.max(1, Math.hypot(forward, strafe))
  slide(
    body,
    distance * (forward * sin - strafe * cos),
    distance * (forward * cos + strafe * sin),
    occupied,
  )
  body.vx = (body.x - x) / dt
  body.vz = (body.z - z) / dt
  body.moving = Math.hypot(body.vx, body.vz)
  if (body.moving > 0) body.travel = Math.atan2(body.vx, body.vz)
}

export function followHumanoid(body, goal, speed, dt, occupied) {
  const distance = dist(body, goal)
  if (distance > 0) body.yaw = Math.atan2(goal.x - body.x, goal.z - body.z)
  moveHumanoid(body, 1, 0, Math.min(speed, distance / dt), dt, occupied)
  return dist(body, goal) < 1e-6
}
