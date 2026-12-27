// A single, copied observation per observer. State belongs to the actor and
// can be discarded with it. LOS queries are sampled, never required for audio.
export function awareness({ range = 12, halfAngle = 1.35, memory = 3 } = {}) {
  if (
    ![range, halfAngle, memory].every(Number.isFinite) ||
    range <= 0 ||
    memory < 0 ||
    halfAngle < 0 ||
    halfAngle > Math.PI
  )
    throw new RangeError('Invalid perception')
  return {
    range,
    cone: Math.cos(halfAngle),
    memory,
    next: 0,
    until: -Infinity,
    mode: 'idle',
    point: { x: 0, z: 0 },
  }
}

// Shared visibility geometry and sampling cadence; callers own observed facts.
export const perceptionCadence = (distance, range) => distance < 6 ? 0.05 : distance <= range ? 0.125 : 0.35
export function inVision(state, self, target, distance) {
  const dx=target.x-self.x,dz=target.z-self.z,d=distance??Math.hypot(dx,dz)
  return d<=state.range && (d<1.6 || dx*Math.sin(self.yaw)-dz*Math.cos(self.yaw)>=state.cone*d)
}

export function observe(
  state,
  time,
  self,
  target,
  { noise = 0, clear = null, alert = false } = {},
) {
  if (!alert && time < state.next && time < state.until) return state.mode
  if (!alert && time < state.next && state.mode === 'idle') return 'idle'
  const dx = target.x - self.x,
    dz = target.z - self.z,
    d = Math.hypot(dx, dz)
  state.next = time + perceptionCadence(d,state.range)
  const vision = inVision(state,self,target,d)
  const seen = vision && (!clear || clear(self, target))
  if (seen || alert || (noise > 0 && d <= noise)) {
    state.until = time + state.memory
    state.point.x = target.x
    state.point.z = target.z
    state.mode = seen ? 'track' : 'investigate'
  } else state.mode = time < state.until ? 'investigate' : 'idle'
  return state.mode
}

// Bounded local navigation. Try both sides and prefer a clear second
// segment. Keep a side while going around a wide convex obstacle.
export function steer(state, now, from, goal, radius, blocked) {
  const dx = goal.x - from.x,
    dz = goal.z - from.z
  const direct = Math.atan2(dx, -dz)
  if (!blocked(from, goal, radius)) {
    state.side = 0
    state.until = 0
    return direct
  }
  if (now < state.until) return state.heading
  const length = Math.min(2.4, Math.hypot(dx, dz) + radius)
  let best = Infinity,
    heading = direct,
    side = 0
  const point = { x: 0, z: 0 }
  for (const deviation of [0.48, 0.93, 1.38, 1.74, 2.16, 2.64]) {
    for (const sign of [1, -1]) {
      const dir = direct + deviation * sign
      point.x = from.x + length * Math.sin(dir)
      point.z = from.z - length * Math.cos(dir)
      if (blocked(from, point, radius)) continue
      const cost =
        deviation +
        (state.side && state.side !== sign ? 1.6 : 0) +
        (blocked(point, goal, radius) ? 3 : 0)
      if (cost < best) {
        best = cost
        heading = dir
        side = sign
      }
    }
    if (best <= deviation) break
  }
  state.heading = heading
  state.side = side
  state.until = now + 0.32
  return heading
}
