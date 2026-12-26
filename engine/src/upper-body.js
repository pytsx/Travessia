import * as T from 'three'
import { clamp, turn } from './physics.js'
import { limbSolver } from './locomotion.js'

// Center of a cylindrical handle in the Quaternius wrist frame (+Z along the grip).
export function palmOffset(side, radius = 0.016) {
  return new T.Vector3((side === 'r' ? -1 : 1) * (0.022 + radius), 0.094, 0.005)
}

export function upperBody(bones) {
  const root = bones.root.parent
  const solve = limbSolver()
  const q = () => new T.Quaternion(),
    v = () => new T.Vector3()
  const pose = []
  function track(bone) {
    pose.push({ bone, value: q() })
    return bone
  }
  // The low guard balances the lumbar spine independently of the gaze.
  track(bones.spine_01)
  const spine = [bones.spine_02, bones.spine_03, bones.neck_01, bones.Head].map(track)
  const forward = v().set(0, 0, 1).applyQuaternion(bones.Head.getWorldQuaternion(q()).invert())
  const arms = ['l', 'r'].map((side, i) => {
    const digits = []
    for (const digit of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      for (let j = 1; j <= 3; j++) {
        const bone = track(bones[digit + '_0' + j + '_' + side])
        const bend = digit === 'thumb' ? [0.12, 0.48, 0.42][j - 1] : [1.12, 1.39, 0.94][j - 1]
        const axis = v().set(1, 0, 0)
        const closed = bone.quaternion.clone().multiply(q().setFromAxisAngle(axis, bend))
        const wide = bone.quaternion
          .clone()
          .multiply(
            q().setFromAxisAngle(
              axis,
              bend * (digit === 'thumb' ? 0.86 : [0.79, 0.86, 0.94][j - 1]),
            ),
          )
        digits.push({ bone, closed, wide, open: bone.quaternion.clone() })
      }
    }
    return {
      side,
      sign: i ? -1 : 1,
      shoulder: track(bones['clavicle_' + side]),
      arm: track(bones['upperarm_' + side]),
      elbow: track(bones['lowerarm_' + side]),
      hand: track(bones['hand_' + side]),
      digits,
      offset: palmOffset(side),
    }
  })
  const model = q(),
    parent = q(),
    delta = q(),
    rotation = q(),
    angles = new T.Euler(0, 0, 0, 'YXZ')
  const actual = v(),
    goal = v(),
    offset = v(),
    orient = q(),
    current = q()
  let saved = false,
    yaw = 0,
    pitch = 0,
    chest = 0,
    nod = 0
  function rotate(bone, x, y, z) {
    bone.parent.getWorldQuaternion(parent)
    rotation.copy(parent).invert().multiply(model)
    delta.setFromEuler(angles.set(x, y, z))
    bone.quaternion.premultiply(parent.copy(rotation).multiply(delta).multiply(rotation.invert()))
  }
  return {
    restore() {
      if (saved) for (const { bone, value } of pose) bone.quaternion.copy(value)
    },
    save() {
      for (const { bone, value } of pose) value.copy(bone.quaternion)
      saved = true
    },
    // Local yaw toward +X, pitch up. Fade at the blind spot instead of
    // flipping from one anatomical limit to the opposite one.
    look(dt, horizontal, vertical, gain = 1) {
      root.getWorldQuaternion(model)
      const angle = turn(0, horizontal)
      const visible = 1 - T.MathUtils.smoothstep(Math.abs(angle), 1.95, Math.PI)
      const fast = 1 - Math.exp(-18 * Math.max(0, dt)),
        slow = 1 - Math.exp(-8 * Math.max(0, dt))
      yaw += fast * (clamp(angle, -1.45, 1.45) * visible - yaw)
      pitch += fast * (clamp(vertical, -0.86, 0.74) - pitch)
      chest += slow * (yaw * 0.33 - chest)
      nod += slow * (pitch * 0.32 - nod)
      rotate(spine[0], -nod * 0.4 * gain, chest * 0.4 * gain, 0)
      rotate(spine[1], -nod * 0.6 * gain, chest * 0.6 * gain, 0)
      // Compensate for the clip's own gaze while preserving some expressive motion.
      actual
        .copy(forward)
        .applyQuaternion(bones.Head.getWorldQuaternion(parent))
        .applyQuaternion(rotation.copy(model).invert())
      const dy = clamp(turn(Math.atan2(actual.x, actual.z), yaw), -1.02, 1.02) * gain * 0.91
      const dx = clamp(Math.asin(clamp(actual.y, -1, 1)) - pitch, -0.62, 0.72) * gain * 0.91
      rotate(spine[2], dx * 0.43, dy * 0.43, 0)
      rotate(spine[3], dx * 0.57, dy * 0.57, 0)
    },
    sway(time, gait, gain) {
      root.getWorldQuaternion(model)
      const wave = Math.cos(gait.phase * Math.PI * 2)
      const breath = Math.sin(time * 2.05) * (1 - gait.move)
      for (const { sign, shoulder, arm, elbow } of arms) {
        rotate(
          shoulder,
          0,
          (-wave * gait.move * 0.048 + sign * breath * 0.012) * gain,
          sign * breath * 0.013 * gain,
        )
        rotate(
          arm,
          (sign * wave * gait.move * 0.085 + breath * 0.02) * gain,
          0,
          -gait.bank * 0.32 * gain,
        )
        rotate(elbow, (-0.055 * gait.run + sign * breath * 0.018) * gain, 0, 0)
      }
    },
    // The idle capture holds a fist. Blend only unoccupied fingers toward
    // their native rest pose before applying explicit grips and gestures.
    relax(gain, idle) {
      if (gain <= 0) return
      root.getWorldQuaternion(model)
      for (const { digits, arm, sign } of arms) {
        for (const { bone, open } of digits) bone.quaternion.slerp(open, gain)
        rotate(arm, 0, 0, -sign * 0.105 * idle)
      }
    },
    grip(side, gain, radius = 0.016) {
      const { digits } = arms[side === 'l' ? 0 : 1]
      const size = clamp((radius - 0.016) / 0.01, 0, 1)
      for (const { bone, closed, wide } of digits)
        bone.quaternion.slerp(rotation.copy(closed).slerp(wide, size), clamp(gain, 0, 1))
    },
    hold(side, point, quaternion, gain = 1) {
      this.reach(side, point, quaternion, gain)
      this.grip(side, gain)
    },
    // World-space center and desired wrist orientation. Blend the wrist
    // before solving so elbow lengths remain constant during approach.
    reach(side, point, quaternion, gain = 1) {
      if (gain <= 0) return
      const { arm, elbow, hand, offset: contact } = arms[side === 'l' ? 0 : 1]
      hand.getWorldQuaternion(current)
      orient.copy(current).slerp(quaternion, gain)
      goal
        .copy(point)
        .sub(
          offset
            .copy(contact)
            .applyQuaternion(quaternion)
            .multiplyScalar(hand.getWorldScale(actual).x),
        )
      goal.lerp(actual.setFromMatrixPosition(hand.matrixWorld), 1 - gain)
      solve(arm, elbow, hand, goal, orient)
    },
  }
}
