import { Quaternion, Vector3 } from 'three'
import { limbSolver } from '../locomotion.js'
import { clamp, turn } from '../physics.js'
import { quadrupedGait } from '../quadruped-presentation.js'
import { motionProfile } from './motion.js'
import { createCreatureRig } from './rig.js'

const right = new Vector3(1, 0, 0),
  up = new Vector3(0, 1, 0),
  down = new Vector3(0, -1, 0)
const slots = ['hand_l', 'hand_r', 'foot_l', 'foot_r']
const ease = (t) => t * t * (3 - 2 * t)
const approach = (a, b, k) => a + (b - a) * k
const valid = (v, max) => Number.isFinite(v) && v > 0 && v <= max

function bind(recipe, bones) {
  const { body, neck, head, tail = [], pad, gaits } = recipe
  if (
    !bones[body] ||
    bones[body].parent.isBone ||
    bones[body].position.y <= 0 ||
    bones[neck]?.parent !== bones[body] ||
    bones[head]?.parent !== bones[neck] ||
    !valid(recipe.minSpeed, 0.1) ||
    !Array.isArray(tail) ||
    tail.some((id, i) => bones[id]?.parent !== bones[i ? tail[i - 1] : body]) ||
    !valid(pad?.width, 1) ||
    !valid(pad.length, 1)
  )
    throw new RangeError('Invalid quadruped anatomy')
  let speed = -1
  const profiles = {}
  for (const key of ['walk', 'trot', 'run']) {
    const g = gaits?.[key]
    if (
      !valid(g?.stride, 4) ||
      !valid(g.lift, 1) ||
      !valid(g.stance, 0.9) ||
      (key === 'run' ? g.stance >= 0.42 : g.stance < 0.5) ||
      !Number.isFinite(g.speed) ||
      g.speed <= speed ||
      (key === 'walk' && g.speed !== 0)
    )
      throw new RangeError('Invalid gait ' + key)
    speed = g.speed
    profiles[key] = {
      walkStride: g.stride,
      walkStance: g.stance,
      walkLift: g.lift,
      walkPairLead: key === 'trot' ? 0 : undefined,
      gallopStride: g.stride,
      gallopStance: g.stance,
      gallopLift: g.lift,
      gallopLead: 0.085,
    }
  }
  const used = new Set([body, neck, head, ...tail])
  const legs = slots.map((slot) => {
    const chain = recipe.legs?.[slot]
    if (!Array.isArray(chain) || chain.length !== 4) throw new RangeError('Missing chain ' + slot)
    let parent = bones[body]
    for (const id of chain) {
      if (used.has(id) || bones[id]?.parent !== parent) throw new RangeError('Invalid chain ' + slot)
      used.add(id)
      parent = bones[id]
    }
    const [upper, lower, ankle, paw] = chain.map((id) => bones[id])
    for (const b of [lower, ankle]) {
      if (b.position.x || b.position.z || b.position.y >= 0) throw new RangeError('Expected -Y bind axis')
    }
    const { x, z } = upper.position
    if (Math.hypot(x, z) < 0.001 || paw.position.y >= 0) throw new RangeError('Invalid leg mount or paw')
    return {
      slot,
      upper,
      lower,
      ankle,
      paw,
      x,
      z,
      front: slot.startsWith('hand'),
      reach: lower.position.length() + ankle.position.length() - 0.002,
      contact: new Vector3(),
      target: new Vector3(),
      rotation: new Quaternion(),
      ankleRotation: new Quaternion(),
      nominal: new Vector3(),
      goal: new Vector3(),
    }
  })
  return { legs, profiles }
}

// Visual only. Call after physics, once per fixed tick. +Z faces forward at yaw 0.
// The rig and the mutable result are owned by this instance. No writes to actor.
export function createQuadruped({ recipe, floor, profile }) {
  if (typeof floor !== 'function') throw new TypeError('Missing support sampler')
  const rig = createCreatureRig(recipe)
  const { root, bones } = rig
  const { legs, profiles } = bind(recipe, bones)
  const { gaits, pad } = recipe
  const body = bones[recipe.body],
    head = bones[recipe.head],
    neck = bones[recipe.neck]
  const tail = (recipe.tail ?? []).map((id) => bones[id])
  const height = body.position.y,
    solve = limbSolver()
  const radius = Math.max(...legs.map((l) => Math.hypot(l.x, l.z)))
  const axis = new Vector3(),
    pole = new Vector3(),
    temp = new Vector3()
  const normal = new Vector3(),
    q = new Quaternion()
  const state = { legs }
  const catalog = profile === undefined ? null : motionProfile(profile, { legs, profiles }, recipe, height)
  const turnStride = 0.65 * gaits.walk.stride
  if (catalog) for (let i = 0; i < legs.length; i++) legs[i].mate = legs[i ^ 1].contact
  const ankleLimit = catalog?.p.limits.ankle ?? 0.52
  const gazeLimit = catalog?.p.limits.head ?? 1.1
  let disposed = false,
    first,
    starting,
    phase,
    lastX,
    lastZ,
    lastYaw,
    time,
    rest,
    alert,
    activity,
    lean,
    drop
  function reset() {
    rig.reset()
    catalog?.reset(state)
    first = true
    starting = true
    time = rest = alert = activity = lean = drop = 0
    Object.assign(state, { distance: 0, cycles: 0, speed: 0, gait: 'stand', gaze: 0, balance: 0 })
    for (const l of legs) {
      if (catalog) l.airHeight = 0
      l.planted = l.wasPlant = true
      l.lift = l.progress = 0
    }
  }
  reset()

  function terrain(x, z) {
    const h = floor(x, z)
    if (!Number.isFinite(h)) throw new RangeError('Invalid quadruped floor')
    return h
  }
  // Fit the sole to a tangent plane, then raise the entire footprint to clear
  // its centre and four corners. Keep the world heading throughout stance.
  function support(l) {
    const { x, z } = l.contact,
      e = pad.width / 2
    normal
      .set(terrain(x - e, z) - terrain(x + e, z), 2 * e, terrain(x, z - e) - terrain(x, z + e))
      .normalize()
    l.rotation.setFromUnitVectors(up, normal).multiply(q.setFromAxisAngle(up, l.heading))
    let y = terrain(x, z)
    if (!catalog?.p.sole)
      for (let i = 0; i < 4; i++) {
        temp.set(i & 1 ? e : -e, 0, (i & 2 ? 0.5 : -0.5) * pad.length).applyQuaternion(l.rotation)
        y = Math.max(y, terrain(x + temp.x, z + temp.z) - temp.y)
      }
    if (catalog) y = catalog.sole(l, terrain, y)
    l.contact.y = y + l.lift + 0.0003
  }
  function stepLeg(l, frame, g, delta, dx, dz, dyaw, yaw, dt, settle) {
    const p = l.contact,
      n = l.nominal
    if (first) {
      p.copy(n)
      l.heading = yaw
    }
    if (state.airborne) {
      catalog.flight(l, yaw, dt)
    } else {
      if (l.airHeight) {
        l.planted = l.wasPlant = true
        l.lift = l.airHeight = 0
      }
      swing(l, frame, g, delta, dx, dz, dyaw, yaw, dt, settle)
    }
    support(l)
    temp.subVectors(p, n).applyQuaternion(q.copy(root.quaternion).invert())
    l.ankleRotation
      .setFromAxisAngle(right, clamp(-temp.z * 1.55, -ankleLimit, ankleLimit))
      .premultiply(root.quaternion)
    l.target.copy(l.paw.position).applyQuaternion(l.ankleRotation).negate().add(p)
  }
  // Stay in the contact frame while planted. Reuse the approved swing for every ground gait.
  function swing(l, frame, g, delta, dx, dz, dyaw, yaw, dt, settle) {
    const p = l.contact,
      n = l.nominal
    const moving = delta > 0
    const drift = Math.hypot(n.x - p.x, n.z - p.z)
    const scheduled = !frame.planted && l.wasPlant
    // If a reversal will close the track, open the leading paw before
    // the projected separation is lost. Never push a planted anchor.
    let open = false
    if (catalog && dyaw * l.x * l.z > 0 && l.planted) {
      const ahead = yaw + (dyaw * 0.075) / dt
      const width = Math.sign(l.x) * ((p.x - l.mate.x) * Math.cos(ahead) - (p.z - l.mate.z) * Math.sin(ahead))
      open = width < pad.width * 1.08
    }
    const release = moving && (open || scheduled || drift > height * (g === gaits.walk ? 0.46 : 0.55))
    l.wasPlant = !moving || frame.planted
    let raised = 0
    for (const b of legs) if (!b.planted) raised++
    const defer = (g === gaits.walk || (catalog && g !== gaits.run && g !== gaits.trot)) && raised >= 2
    if (defer && l.planted) l.wasPlant = true
    if (
      l.planted &&
      !defer &&
      (release || (settle && (drift > 0.008 || Math.abs(turn(l.heading, yaw)) > 0.08)))
    ) {
      l.planted = false
      l.progress = 0
      l.peak = moving ? g.lift : Math.min(g.lift, 0.025 + 0.24 * drift)
      l.window = starting && moving ? (g === gaits.trot ? 0.25 : g === gaits.run ? 0.43 : 0.24) : 1 - g.stance
    }
    if (!l.planted) {
      // Re-target only the unsampled part of the swing. Stopping settles the
      // lifted limbs instead of freezing them or restarting from bind pose.
      const a = l.progress
      const b = (l.progress = Math.min(1, a + (moving ? delta / l.window : dt / 0.19)))
      const k = b === 1 ? 1 : (ease(b) - ease(a)) / (1 - ease(a))
      const lead = moving ? ((1 - b) * l.window + g.stance * 0.5) / delta : 0
      const limit = catalog ? catalog.p.timing.turnStride / radius : 1.1
      const facing = yaw + clamp(dyaw * lead, -limit, limit)
      l.goal.set(l.x, 0, l.z).applyAxisAngle(up, facing).add(root.position)
      if (catalog && dyaw) {
        // Extend the measured tangent around the turn instead of continuing
        // along a straight chord. Only an airborne paw may change its goal.
        const angle = facing - yaw
        const scale = Math.abs(angle) < 1e-6 ? lead : (lead * Math.sin(angle / 2)) / (angle / 2)
        const ca = Math.cos(angle / 2),
          sa = Math.sin(angle / 2)
        l.goal.x += (dx * ca + dz * sa) * scale
        l.goal.z += (dz * ca - dx * sa) * scale
      } else {
        l.goal.x += dx * lead
        l.goal.z += dz * lead
      }
      if (catalog && state.turnBlend > 1e-5) {
        const side = Math.sign(l.x),
          c = Math.cos(yaw) * side,
          s = -Math.sin(yaw) * side
        const mate = l.mate
        const width = (l.goal.x - mate.x) * c + (l.goal.z - mate.z) * s
        const extra = Math.max(0, pad.width * 1.3 - width)
        l.goal.x += extra * c
        l.goal.z += extra * s
      }
      // A late reversal or cancel cannot displace a nearly grounded paw
      // by the whole prediction error in one tick.
      const travel = Math.hypot(l.goal.x - p.x, l.goal.z - p.z)
      const cap = height * (moving ? 10 : 4) * dt
      p.lerp(l.goal, travel * k > cap ? cap / travel : k)
      l.heading += clamp(turn(l.heading, facing) * k, -dt * 10, dt * 10)
      l.lift = l.peak * Math.sin(Math.PI * b) ** 2
      l.planted = b === 1
    }
  }
  function solveLeg(l) {
    const { upper, lower, ankle, paw, target } = l
    // Sample a stable anatomical pole: elbows caudal, stifles cranial.
    // The engine solver uses the sampled hinge as its preferred plane.
    axis.subVectors(target, temp.setFromMatrixPosition(upper.matrixWorld)).normalize()
    pole
      .set(0, 0, l.front ? -1 : 1)
      .applyQuaternion(root.quaternion)
      .projectOnPlane(axis)
      .normalize()
    axis.addScaledVector(pole, 0.6).normalize().applyQuaternion(body.getWorldQuaternion(q).invert())
    upper.quaternion.setFromUnitVectors(down, axis)
    lower.quaternion.identity()
    ankle.updateWorldMatrix(true, false)
    solve(upper, lower, ankle, target, l.ankleRotation, pole)
    paw.quaternion.copy(l.ankleRotation).invert().multiply(l.rotation)
    paw.updateWorldMatrix(false, true)
    l.error = temp.setFromMatrixPosition(paw.matrixWorld).distanceTo(l.contact)
  }

  function apply({
    actor,
    yaw = actor?.yaw,
    gaze = 0,
    posture = 'stand',
    imbalance = 0,
    shift = 0,
    cancel = false,
    dt,
  }) {
    if (disposed) throw new Error('Disposed quadruped')
    const { x, z } = actor ?? {}
    if (
      ![x, z, yaw, gaze, imbalance, shift].every(Number.isFinite) ||
      !valid(dt, 0.12) ||
      !['stand', 'rest', 'alert'].includes(posture)
    )
      throw new RangeError('Invalid quadruped frame')
    const dx = first ? 0 : x - lastX,
      dz = first ? 0 : z - lastZ,
      dyaw = first ? 0 : turn(lastYaw, yaw)
    const d = Math.hypot(dx, dz),
      arc = radius * Math.abs(dyaw)
    // Ignore sub-millimetre settling on a stationary capsule.
    const motion = d + arc > recipe.minSpeed * dt ? d + arc : 0
    state.distance += d
    state.speed = d / dt
    let name = state.speed >= gaits.run.speed ? 'run' : state.speed >= gaits.trot.speed ? 'trot' : 'walk'
    if (catalog) name = catalog.resolve(state, actor, dx, dz, arc, yaw, dt, name, motion, dyaw)
    const g = gaits[name] ?? catalog.p[name]
    const delta = motion && !state.airborne ? d / g.stride + arc / turnStride : 0
    state.cycles += delta
    if (starting) phase = name === 'trot' ? 0.25 : 0
    phase = (phase + delta) % 1
    const cycle = state.cycles % 1
    const sample = quadrupedGait(phase * g.stride, name === 'run' ? 'gallop' : 'walk', profiles[name])
    if (catalog && arc > d && state.speed < catalog.p.slow.maxSpeed) {
      // Reuse the approved four-beat windows. The opening paw goes
      // first on each axle. Alternate fore and hind contacts.
      const p = sample.pose
      const [fl, fr, rl, rr] =
        dyaw > 0 ? ['hand_l', 'hand_r', 'foot_r', 'foot_l'] : ['hand_r', 'hand_l', 'foot_l', 'foot_r']
      const { foot_l, hand_r, foot_r, hand_l } = p
      p[fl] = foot_l
      p[fr] = foot_r
      p[rl] = hand_r
      p[rr] = hand_l
    }
    const k = 1 - Math.exp(-dt * 9)
    time += dt
    rest = approach(rest, !cancel && !motion && posture === 'rest' ? 1 : 0, 1 - Math.exp(-dt * 4))
    alert = approach(alert, !cancel && posture === 'alert' ? 1 : 0, k)
    activity = approach(activity, Math.min(1, (motion / dt) * 2.5), k)
    state.gaze = approach(state.gaze, cancel ? 0 : clamp(gaze, -gazeLimit, gazeLimit), k)
    lean = approach(lean, cancel ? 0 : clamp(imbalance, -1, 1), k)
    state.balance = lean
    state.gait = motion ? (arc > d ? 'turn' : name) : rest > 0.5 ? 'rest' : alert > 0.5 ? 'alert' : 'stand'
    if (state.airborne) state.gait = 'jump'
    else if (state.transition === 'landing') state.gait = 'land'
    const wave = cycle * 2 * Math.PI
    const h = terrain(x, z)
    root.position.set(x, h + (state.clearance ?? 0), z)
    root.rotation.y = yaw
    const settled = !motion && legs.every((l) => l.planted)
    let pair
    for (const l of legs) {
      l.nominal.set(l.x, 0, l.z).applyQuaternion(root.quaternion).add(root.position)
      const diagonal = l.front === l.slot.endsWith('_l')
      stepLeg(
        l,
        sample.pose[l.slot],
        g,
        delta,
        dx,
        dz,
        dyaw,
        yaw,
        dt,
        settled && (pair === undefined || diagonal === pair),
      )
      if (!l.planted) pair = diagonal
    }
    const slope = (a, b) => Math.atan2(terrain(x + a, z + b) - terrain(x - a, z - b), 2 * radius)
    const sx = radius * Math.sin(yaw),
      sz = radius * Math.cos(yaw)
    const beat = activity * Math.sin(wave * 2)
    body.position.x = height * (0.04 * activity * Math.sin(wave) - 0.095 * lean)
    body.position.y = height * (1 - 0.32 * rest + 0.016 * alert + 0.006 * Math.sin(time * 3) + 0.024 * beat)
    body.rotation.set(
      -slope(sx, sz) + 0.075 * rest + 0.04 * activity * Math.cos(wave),
      0.045 * activity * Math.sin(wave),
      slope(sz, -sx) + 0.19 * lean + 0.028 * beat,
    )
    neck.rotation.set(0.48 * rest - 0.23 * alert - 0.055 * beat, state.gaze * 0.37, -0.12 * lean)
    head.rotation.set(-0.27 * rest + 0.1 * alert + 0.03 * Math.cos(time * 3), state.gaze * 0.63, -0.06 * lean)
    tail.forEach((b, i) =>
      b.rotation.set(
        0.27 * activity + 0.13 * alert - 0.1 * rest + 0.052 * Math.sin(time * 3 - i),
        0.14 * Math.sin(time * 2.1 - i) + 0.21 * activity * Math.sin(wave - i) + 0.52 * rest,
        0,
      ),
    )
    catalog?.pose(state, body, head, root, wave, activity, cancel ? 0 : shift)
    root.updateMatrixWorld(true)
    // Lower the trunk before IK if extension would exceed a chain's reach.
    // Recovery is damped. Never stretch bones or move the physics root.
    drop *= 1 - k
    for (const l of legs) {
      temp.setFromMatrixPosition(l.upper.matrixWorld).sub(l.target)
      const vertical = Math.sqrt(Math.max(0, l.reach ** 2 - temp.x ** 2 - temp.z ** 2))
      drop = Math.max(drop, temp.y - vertical)
    }
    body.position.y -= Math.min(drop, height * 0.3)
    body.updateMatrixWorld(true)
    for (const l of legs) solveLeg(l)
    lastX = x
    lastZ = z
    lastYaw = yaw
    first = false
    starting = !motion
    return state
  }
  function rebase(dx, dz) {
    if (![dx, dz].every(Number.isFinite)) throw new RangeError('Invalid rebase')
    if (first) return
    lastX += dx
    lastZ += dz
    root.position.x += dx
    root.position.z += dz
    for (const l of legs) {
      l.contact.x += dx
      l.contact.z += dz
    }
    root.updateMatrixWorld(true)
  }
  return {
    rig,
    apply,
    rebase,
    reset,
    dispose() {
      disposed = true
      rig.dispose()
    },
  }
}
