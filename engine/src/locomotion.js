import * as T from 'three'
import { clamp, turn } from './physics.js'
const smooth = T.MathUtils.smoothstep
const mix = T.MathUtils.lerp
const tau = Math.PI * 2

// One distance clock for idle, walk and run. Both source clips start with
// left heel strike, but their double-support and flight intervals differ.
export class Gait {
  constructor({ walkLength = 1.46, runLength = 3.45, runContact = 0.21 } = {}) {
    this.walkLength = walkLength
    this.runLength = runLength
    this.runContact = runContact
  }
  get length() { return mix(this.walkLength, this.runLength, this.run) }
  phase = 0
  speed = 0
  lean = 0
  bank = 0
  shift = 0
  run = 0
  move = 0
  direction = 1
  pivot = 0
  update(dt, body, scale = 1, heading = body.yaw || 0) {
    const distance = Math.hypot(body.x - this.x, body.z - this.z) / scale
    const requested = Math.max(0, body.moving || 0) / scale
    const speed = distance === 0 && dt > 0 ? 0 : requested
    const travel = body.travel ?? heading
    const delta = turn(heading, travel)
    this.delta = delta
    const old = this.speed
    const blend = 1 - Math.exp(-dt * 13)
    this.speed = mix(old, speed, blend)
    this.move = smooth(this.speed, 0.025, 1.12)
    this.run = smooth(this.speed, 1.95, 4.15)
    const forward = Math.cos(delta)
    if (speed > 0.15 && Math.abs(forward) > 0.45) this.direction = forward < 0 ? -1 : 1
    if (speed < 0.05) this.direction = 1
    const reset =
      !Number.isFinite(distance) || distance > Math.max(1.2, speed * dt * 3) || dt > 0.22
    // If animation is throttled, the last rendered position is authoritative.
    const length = this.length
    const airborne = body.grounded === false || (body.grounded == null && body.y > 0.01)
    const step = reset || airborne ? 0 : distance
    if (Number.isFinite(body.plantPhase) && !airborne) this.phase = body.plantPhase
    else if (step) this.phase = (this.phase + 1 + step / ((this.matchedLength || length) * (this.motorPeriod ?? 1))) % 1
    const accel = dt > 0 ? (this.speed - old) / dt : 0
    const angular = reset || !dt ? 0 : turn(this.heading, heading) / dt
    // Release the idle anchors progressively when turning in place so
    // the ankles never cross during a half-turn.
    this.pivot = reset
      ? 0
      : mix(this.pivot, smooth(Math.abs(angular), 0.08, 1.8), 1 - Math.exp(-dt * 26))
    const load = (this.contact(0) - this.contact(1)) * this.move
    this.shift = mix(this.shift, 0.023 * load, blend)
    this.lean = mix(
      this.lean,
      clamp(0.007 * accel + 0.011 * this.speed, -0.105, 0.16) * forward,
      blend,
    )
    this.bank = mix(
      this.bank,
      clamp(0.011 * angular * this.speed + 0.065 * Math.sin(delta) * this.move, -0.19, 0.19),
      blend,
    )
    this.x = body.x
    this.z = body.z
    this.heading = heading
    return reset
  }
  weight(id) {
    switch (id) {
      case 'idle':
        return 1 - this.move
      case 'walk':
        return this.move * (1 - this.run)
      case 'run':
        return this.move * this.run
      default:
        return 0
    }
  }
  contact(side) {
    const u = (this.phase + (side === 0 ? 0 : 0.5)) % 1
    const end = mix(0.49, this.runContact, this.run)
    return mix(1 - this.pivot, smooth(u, 0, 0.06) * (1 - smooth(u, end - 0.09, end)), this.move)
  }
}

const vector = () => new T.Vector3()
const rotation = () => new T.Quaternion()

// Two-bone IK. Use the sampled hinge as a pole and clamp unreachable
// targets to the actual skeleton. Scratch objects are reused for both sides.
let contactSolver
export function setContactSolver(factory) {
  contactSolver = factory
}
export function limbSolver() {
  if (contactSolver) return contactSolver()
  const origin = vector(),
    hinge = vector(),
    end = vector(),
    axis = vector(),
    pole = vector(),
    joint = vector()
  const a = vector(),
    b = vector(),
    delta = rotation(),
    base = rotation(),
    world = rotation()
  function aim(bone, at, from, to) {
    delta.setFromUnitVectors(a.subVectors(from, at).normalize(), b.subVectors(to, at).normalize())
    world.copy(bone.parent.getWorldQuaternion(base))
    bone.quaternion.premultiply(base.invert().multiply(delta).multiply(world))
  }
  return (proximal, distal, tip, target, orientation, forward, jointState, dt) => {
    origin.setFromMatrixPosition(proximal.matrixWorld)
    hinge.setFromMatrixPosition(distal.matrixWorld)
    end.setFromMatrixPosition(tip.matrixWorld)
    const upper = origin.distanceTo(hinge),
      lower = hinge.distanceTo(end)
    axis.subVectors(target, origin)
    let d = clamp(axis.length(), Math.abs(upper - lower) + 0.0001, upper + lower - 0.0001)
    axis.normalize()
    if (jointState && dt != null) {
      // Constrain flexion before solving, so neither bone changes length.
      // Full extension is singular. Preserve a small bend under load.
      const desired = clamp(
        Math.acos(clamp((d * d - upper * upper - lower * lower) / (2 * upper * lower), -1, 1)),
        jointState.minBend ?? 0.06,
        jointState.maxBend ?? 2.42,
      )
      const last = jointState.flexion ?? desired
      const bend = (jointState.flexion = clamp(desired, last - 22 * dt, last + 22 * dt))
      d = Math.sqrt(upper * upper + lower * lower + 2 * upper * lower * Math.cos(bend))
      target.copy(origin).addScaledVector(axis, d)
    }
    const along = (upper * upper + d * d - lower * lower) / (2 * d)
    pole.subVectors(hinge, origin)
    pole.addScaledVector(axis, -pole.dot(axis))
    // The sampled knee can cross the new hip-to-ankle axis on an incline.
    // Keep its bend on the anatomical front, even near full extension.
    if (forward) {
      const front = a.copy(forward).projectOnPlane(axis).normalize()
      const depth = pole.dot(front)
      if (depth < 0.045 * upper) pole.addScaledVector(front, 0.045 * upper - depth)
      // Only the articulated profile supplies an anatomical plane. Preserve
      // the sampled direction within its cone, even near full extension.
      if (jointState?.plane != null && front.lengthSq() > .99) {
        const longitudinal = pole.dot(front)
        pole.addScaledVector(front, -longitudinal)
          .clampLength(0, longitudinal * Math.tan(jointState.plane))
          .multiplyScalar(jointState.poleWeight??1)
          .addScaledVector(front, longitudinal)
      }
    }
    if (pole.lengthSq() < 1e-8)
      pole
        .set(0, 0, 1)
        .applyQuaternion(proximal.parent.getWorldQuaternion(world))
        .projectOnPlane(axis)
    joint
      .copy(origin)
      .addScaledVector(axis, along)
      .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, upper * upper - along * along)))
    aim(proximal, origin, hinge, joint)
    tip.updateWorldMatrix(true, false)
    hinge.setFromMatrixPosition(distal.matrixWorld)
    end.setFromMatrixPosition(tip.matrixWorld)
    aim(distal, hinge, end, target)
    tip.quaternion.copy(distal.getWorldQuaternion(world).invert().multiply(orientation))
    tip.updateWorldMatrix(false, false)
  }
}

// Create before playing the first clip, when bone matrices are in bind space.
// floor(x,z) and anchors share the support frame (world or moving deck).
export function footPlacement(bones) {
  const solve = limbSolver()
  const forward = vector()
  const modelRoot=bones.pelvis.parent.parent
  // Bind samples belong to the model, even when an actor has already
  // been placed or only its head has had its world matrix refreshed.
  // Compose the two short chains once, without updating the scene.
  const local = new T.Matrix4()
  function bindInModel(bone) {
    if (bone === modelRoot) return new T.Matrix4()
    return bindInModel(bone.parent).multiply(local.compose(bone.position, bone.quaternion, bone.scale))
  }
  const legs = ['l', 'r'].map((side, i) => {
    const foot = bones['foot_' + side]
    const bind = bindInModel(foot)
    const inv = bind.clone().invert()
    const sole = (z) => new T.Vector3(i ? -0.11 : 0.11, 0, z).applyMatrix4(inv)
    return {
      foot,
      rest: vector().setFromMatrixPosition(bind),
      calf: bones['calf_' + side],
      thigh: bones['thigh_' + side],
      heel: sole(-0.116),
      toe: sole(0.116),
      anchor: vector(),
      locked: false,
      load: 0,
      point: vector(),
    }
  })
  const pose = [
    bones.pelvis,
    bones.spine_01,
    ...legs.flatMap((l) => [l.thigh, l.calf, l.foot]),
  ].map((bone) => ({ bone, q: rotation(), p: vector() }))
  let saved = false
  const heel = vector(),
    toe = vector(),
    ankle = vector(),
    target = vector(),
    shift = vector(),
    along = vector(),
    flat = vector()
  const travel=vector(),left=vector(),heading=vector(),center=vector(),restWorld=vector(),directionalShift=vector(),probe=vector()
  const correction = rotation(),
    orientation = rotation(),
    identity = rotation(),
    inverse = new T.Matrix4()
  const axis = vector(),
    lean = rotation(),
    bank = rotation()
  function balance(gait, gain) {
    const pelvis = bones.pelvis
    // Model axes, independent of the bone's native roll.
    const basis = pelvis.parent.quaternion
    const move = shift
      .set(gait.shift * gain, 0, 0)
      .applyQuaternion(orientation.copy(basis).invert())
    pelvis.position.add(move)
    function incline(bone, x, z) {
      lean.setFromAxisAngle(axis.set(1, 0, 0), x * gain)
      bank.setFromAxisAngle(axis.set(0, 0, 1), z * gain)
      const parent = bone.parent.getWorldQuaternion(orientation)
      const model = bones.root.parent.getWorldQuaternion(correction)
      const q = identity.copy(parent).invert().multiply(model)
      bone.quaternion.premultiply(parent.copy(q).multiply(lean).multiply(bank).multiply(q.invert()))
    }
    incline(pelvis, gait.lean * 0.32, gait.bank * 0.32 + gait.shift * 0.6)
    incline(bones.spine_01, gait.lean * 0.68, gait.bank * 0.68 - gait.shift * 0.6)
  }
  return {
    legs,
    restore() {
      if (saved)
        for (const { bone, q, p } of pose) {
          bone.quaternion.copy(q)
          bone.position.copy(p)
        }
    },
    save() {
      for (const { bone, q, p } of pose) {
        q.copy(bone.quaternion)
        p.copy(bone.position)
      }
      saved = true
    },
    reset() {
      for (const leg of legs) {
        leg.locked = false
        leg.flexion = undefined
      }
    },
    balance,
    place(floor, gait, { frame = null, scale = 1, gain = 1, clearance = 0, dt } = {}) {
      const model = bones.pelvis.parent.parent
      if (model) model.updateWorldMatrix(true, false)
      forward.set(0, 0, 1)
      if (model) forward.transformDirection(model.matrixWorld)
      if (frame) inverse.copy(frame).invert()
      else inverse.identity()
      // Preserve the authored directional pose but expand its short foot
      // excursions to the measured world stride, before the same contact IK.
      // Only ground locomotion opts in; moving platforms and static feet keep
      // their original target path. No simulation displacement is altered.
      const directional=!frame&&gait&&gait.move>.05?clamp(gait.directionalWeight||0,0,1)*gait.move:0
      let reach=0
      if(directional>.001){
        heading.copy(forward).setY(0).normalize();left.set(heading.z,0,-heading.x)
        travel.copy(heading).multiplyScalar(Math.cos(gait.delta)).addScaledVector(left,-Math.sin(gait.delta)*(gait.presentationAxis??1))
        bones.pelvis.updateWorldMatrix(true,false)
        center.setFromMatrixPosition(bones.pelvis.matrixWorld)
        reach=clamp(gait.matchedLength/Math.max(.1,gait.sourceLength)-1,0,2.4)*directional
      }
      for (let i = 0; i < 2; i++) {
        const leg = legs[i],
          foot = leg.foot
        foot.updateWorldMatrix(true, false)
        const load = (leg.load = (gait ? gait.contact(i) : 1) * gain)
        ankle.setFromMatrixPosition(foot.matrixWorld).applyMatrix4(inverse)
        heel.copy(leg.heel).applyMatrix4(foot.matrixWorld).applyMatrix4(inverse)
        toe.copy(leg.toe).applyMatrix4(foot.matrixWorld).applyMatrix4(inverse)
        if(directional>.001){
          restWorld.copy(leg.rest).applyMatrix4(model.matrixWorld)
          const excursion=probe.subVectors(ankle,restWorld).dot(travel)
          directionalShift.copy(travel).multiplyScalar(clamp(excursion*reach,-.24*scale,.24*scale))
          probe.copy(ankle).add(directionalShift)
          const sign=i?-1:1,lateral=probe.sub(center).dot(left)
          directionalShift.addScaledVector(left,sign*Math.max(0,.045*scale*directional-sign*lateral))
          ankle.add(directionalShift);heel.add(directionalShift);toe.add(directionalShift)
        }
        const point = leg.point.lerpVectors(heel, toe, 0.5)
        if (load < 0.1) leg.locked = false
        // Let the stance pivot during sharp turns instead of snapping back.
        if (!leg.locked) {
          leg.anchor.copy(point)
          leg.locked = load > 0.15
        }
        shift
          .subVectors(leg.anchor, point)
          .setY(0)
          .clampLength(0, 0.23 * scale)
        leg.anchor.copy(point).add(shift)
        shift.multiplyScalar(load)
        if(directional>.001){
          probe.copy(ankle).add(shift)
          const sign=i?-1:1,lateral=probe.sub(center).dot(left)
          directionalShift.copy(left).multiplyScalar(sign*Math.max(0,.045*scale*directional-sign*lateral))
          shift.add(directionalShift)
          if(leg.locked)leg.anchor.add(directionalShift)
        }
        heel.add(shift)
        toe.add(shift)
        let h = floor(heel.x, heel.z),
          t = floor(toe.x, toe.z)
        along.subVectors(toe, heel).normalize()
        flat.copy(along).setY(0).normalize()
        flat.y = clamp((t - h) / (0.232 * scale), -0.55, 0.55)
        correction.setFromUnitVectors(along, flat.normalize()).slerp(identity.identity(), 1 - load)
        // Rotate around the ankle, then project the lower sole sample.
        const pivot = target.copy(ankle).add(shift)
        for (const v of [heel, toe]) v.sub(pivot).applyQuaternion(correction).add(pivot)
        // Pitching the foot around the ankle also moves its contact patch.
        // Cancel that horizontal arc during stance.
        if (load > 0) {
          shift.add(point)
          point.lerpVectors(heel, toe, 0.5)
          shift.sub(point).setY(0)
          heel.add(shift)
          toe.add(shift)
          target.add(shift)
          h = floor(heel.x, heel.z)
          t = floor(toe.x, toe.z)
        }
        const rise = Math.max(h - heel.y, t - toe.y) + clearance
        target.y += clamp(rise, -0.25 * scale, 0.34 * scale) * (rise > 0 ? gain : load)
        point.lerpVectors(heel, toe, 0.5)
        point.y = floor(point.x, point.z)
        if (frame) {
          target.applyMatrix4(frame)
          orientation.setFromRotationMatrix(frame)
          correction.premultiply(orientation).multiply(orientation.invert())
        }
        foot.getWorldQuaternion(orientation)
        solve(
          leg.thigh,
          leg.calf,
          leg.foot,
          target,
          orientation.premultiply(correction),
          forward,
          leg,
          dt,
        )
      }
    },
  }
}
