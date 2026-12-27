import { clamp } from '../physics.js'
import { Vector3 } from 'three'

function check(condition, field) {
  if (!condition) throw new RangeError('Invalid animal motion: ' + field)
}
function validate(p, legs, gaits, height, pad) {
  check(p?.version === 1, 'version')
  if (p.sole !== undefined) {
    check(Array.isArray(p.sole) && p.sole.length >= 3 && p.sole.length <= 48, 'sole vertices')
    for (const point of p.sole) {
      check(
        Array.isArray(point) &&
          point.length === 2 &&
          point.every(Number.isFinite) &&
          Math.abs(point[0]) <= pad.width / 2 &&
          Math.abs(point[1]) <= pad.length / 2,
        'sole outline',
      )
    }
  }
  const track = Math.min(...legs.map((l) => Math.abs(l.x)))
  const number = (v, min, max, key) => check(Number.isFinite(v) && v >= min && v <= max, key)
  for (const l of legs) {
    check(
      (l.slot.endsWith('_l') ? 1 : -1) * l.x > pad.width / 2 && (l.front ? l.z : -l.z) > pad.length,
      'stance',
    )
    check(height + l.upper.position.y + l.paw.position.y < l.reach, 'standing reach')
  }
  for (const k of ['slow', 'reverse', 'lateral']) {
    const m = p[k]
    number(m?.maxSpeed, 0.05, gaits.trot.speed, k + ' speed')
    number(m.stride, 0.04, k === 'lateral' ? 2 * track - pad.width * 0.65 : gaits.walk.stride, k + ' stride')
    number(m.stance, 0.51, 0.85, k + ' stance')
    number(m.lift, 0.01, height * 0.23, k + ' lift')
  }
  const { timing: t, body: b, limits: a } = p
  number(t?.pairLead, 0, Math.min(0.1, gaits.trot.stance - 0.5), 'pairLead')
  number(t.frontPhase, 0.35, 0.65, 'frontPhase')
  number(t.gallopLead, 0, 0.5 - gaits.run.stance, 'gallopLead')
  number(t.turnStride, 0.1, Math.min(height, track * 1.5), 'turnStride')
  number(b?.response, 2, 24, 'response')
  number(b.sway, 0, 0.08, 'sway')
  number(b.transfer, 0, 0.3, 'transfer')
  number(b.twist, 0, 0.09, 'twist')
  number(b.brakePitch, 0, 0.12, 'brakePitch')
  number(a?.speed, gaits.run.speed, 6, 'speed')
  number(a.ankle, 0.1, 0.75, 'ankle')
  number(a.head, 0, 1.1, 'head')
  number(a.maxLift, 0.02, height * 0.36, 'maxLift')
  number(a.jump, 0, height, 'jump')
  for (const g of [gaits.walk, gaits.trot, gaits.run, p.slow, p.reverse, p.lateral])
    check(g.lift <= a.maxLift, 'lift envelope')
}

// Optional modulation of #205. The host supplies a resolved grounded capsule
// and feet-relative elevation. Never write the actor or integrate velocity.
export function motionProfile(profile, { legs, profiles }, recipe, height) {
  const { gaits, pad } = recipe
  const p = structuredClone(profile)
  validate(p, legs, gaits, height, pad)
  const { body: b, limits, timing: t } = p
  profiles.trot.walkPairLead = t.pairLead
  profiles.run.gallopFrontPhase = t.frontPhase
  profiles.run.gallopLead = t.gallopLead
  for (const key of ['slow', 'reverse', 'lateral']) {
    const g = p[key]
    profiles[key] = {
      walkStride: g.stride,
      walkStance: g.stance,
      walkLift: g.lift,
      walkPairLead: key === 'lateral' ? 0 : undefined,
    }
  }
  const offset = new Vector3()
  let lag,
    bend,
    lookAhead,
    bank,
    swayYaw,
    swayMount,
    follow,
    previousSpeed,
    weight,
    pitch,
    lateral,
    lift,
    wasAir,
    impact,
    response,
    brake,
    support
  function reset(state) {
    Object.assign(state, {
      turnBlend: 0,
      airborne: false,
      clearance: 0,
      transition: 'steady',
      loadShift: 0,
      supports: 4,
      outsideEnvelope: false,
      forward: 0,
      sideways: 0,
    })
    previousSpeed = weight = pitch = lateral = lift = impact = brake = support = 0
    lag = bend = lookAhead = bank = swayYaw = swayMount = 0
    wasAir = false
    for (const l of legs) l.mountZ = l.z
  }
  function resolve(state, actor, dx, dz, arc, yaw, dt, name, moving, dyaw) {
    const forward = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / dt
    const sideways = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / dt
    const speed = state.speed
    response = 1 - Math.exp(-b.response * dt)
    const change = speed - previousSpeed
    brake += (clamp(change / (dt * 3), -1, 1) - brake) * response
    previousSpeed = speed
    const turning = arc > speed * dt
    // Signed yaw already resolved by the host. Let the pelvis follow the
    // shoulders, and unwind on exit even if the next command is cancelled.
    const k = 1 - Math.exp(-dt * (b.response + 6))
    // Filter the gait wave separately from root yaw. Holding the chest
    // against a counter-swing and then catching up caused a velocity spike
    // on reversals. Preserve the unfiltered straight-line motion.
    follow = k + (1 - k) * Math.exp(-Math.max(Math.abs(dyaw / dt), state.turnBlend) * 12)
    lag = clamp((lag + dyaw) * Math.exp(-dt * (b.response + 10)), -0.15, 0.15)
    bend += (clamp(dyaw / dt, -2.8, 2.8) * 0.079 - bend) * k
    // A second response stage avoids snapping the head on the first and
    // last frame of a constant-rate turn, independently of commanded gaze.
    lookAhead += (0.55 * bend + lag - lookAhead) * response
    bank += (clamp((forward * dyaw) / dt, -5, 5) * 0.018 - bank) * k
    state.turnBlend += (Math.min(1, Math.abs(dyaw / dt) * 1.5) - state.turnBlend) * k

    const side = Math.abs(sideways) > Math.abs(forward)
    const limit = side ? p.lateral.maxSpeed : forward < 0 ? p.reverse.maxSpeed : limits.speed
    if (moving) {
      if (turning) name = 'walk'
      else if (side) name = 'lateral'
      else if (forward < 0) name = 'reverse'
      else if (speed < p.slow.maxSpeed) name = 'slow'
    }
    const y = actor.grounded === false ? actor.y : 0
    check(Number.isFinite(y), 'resolved elevation')
    lift = Math.max(0, y)
    const air = actor.grounded === false && lift > 0.006
    if (wasAir && !air) impact = 1
    if (air) impact = 0
    state.airborne = air
    state.outsideEnvelope = speed > limit + 0.025 || lift > limits.jump
    state.transition = air
      ? 'flight'
      : impact > 0.03
        ? 'landing'
        : brake > 0.17
          ? 'accelerate'
          : brake < -0.17
            ? 'brake'
            : 'steady'
    state.forward = forward
    state.sideways = sideways
    state.clearance = air ? lift : 0
    impact *= Math.exp(-dt * 9)
    wasAir = air
    return name
  }
  function flight(l, yaw, dt) {
    // Follow the measured elevation even during cancellation. Tuck and
    // unfold by available space, without predicting the time of impact.
    const k = 1 - Math.exp(-dt * 16)
    l.contact.lerp(l.nominal, k)
    l.heading += Math.atan2(Math.sin(yaw - l.heading), Math.cos(yaw - l.heading)) * k
    l.planted = false
    l.wasPlant = true
    l.progress = 1
    const tuck = Math.min(limits.maxLift * 0.65, lift * 0.38)
    l.lift = lift + Math.max(tuck, (l.lift - (l.airHeight || 0)) * (1 - k))
    l.airHeight = lift
  }
  function pose(state, body, head, root, wave, activity, shift) {
    let count = 0,
      center = 0
    const yaw = root.rotation.y
    for (const l of legs)
      if (l.planted) {
        count++
        center +=
          (l.contact.x - root.position.x) * Math.cos(yaw) - (l.contact.z - root.position.z) * Math.sin(yaw)
      }
    support += ((count ? center / count + clamp(shift, -1, 1) * height * 0.48 : 0) - support) * response
    weight += ((state.airborne ? 0 : activity) - weight) * response
    pitch += (brake * b.brakePitch + impact * 0.07 - pitch) * response
    lateral += (clamp(state.sideways, -1, 1) - lateral) * response
    body.position.y -= height * 0.08 * impact
    body.position.x += support * b.transfer + height * b.sway * weight * Math.sin(wave)
    body.rotation.x -= pitch
    body.rotation.z -= lateral * 0.06
    head.rotation.x += pitch * 0.7
    body.rotation.z += bank
    swayYaw += (body.rotation.y * (1 - 0.72 * state.turnBlend) - swayYaw) * follow
    swayMount += (Math.sin(wave) * b.twist * weight * (1 - 0.75 * state.turnBlend) - swayMount) * follow
    body.rotation.y = swayYaw - lag
    head.rotation.y -= swayYaw * 0.55
    const lead = clamp(lookAhead, -limits.head - state.gaze, limits.head - state.gaze)
    head.parent.rotation.y += lead * 0.37
    head.rotation.y += lead * 0.63
    // Opposed shoulder/hip excursions around the two girdles. Only the
    // sockets move, never the lengths of the three limb segments.
    for (const l of legs) {
      const excursion = (l.front ? 1 : -1) * l.x * swayMount
      l.upper.position.z = l.mountZ + excursion + (l.front ? -1 : 1) * l.x * (bend + lookAhead) * 0.25
    }
    state.supports = count
    state.loadShift = support * b.transfer
  }
  function sole(l, terrain, y) {
    if (p.sole) {
      for (const point of p.sole) {
        offset.set(point[0], 0, point[1]).applyQuaternion(l.rotation)
        y = Math.max(y, terrain(l.contact.x + offset.x, l.contact.z + offset.z) - offset.y)
      }
      return y
    }
    // Additional probes along the footprint for a change of triangle within
    // the pad. Use the local tangent normal already computed by #205.
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        if ((Math.abs(i) === 2 && Math.abs(j) === 2) || (!i && !j)) continue
        offset.set((i * pad.width) / 4, 0, (j * pad.length) / 4).applyQuaternion(l.rotation)
        y = Math.max(y, terrain(l.contact.x + offset.x, l.contact.z + offset.z) - offset.y)
      }
    return y
  }
  return { p, reset, resolve, flight, pose, sole }
}
