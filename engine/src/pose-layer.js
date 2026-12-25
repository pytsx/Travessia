import * as T from 'three'
import { limbSolver } from './locomotion.js'

// Secondary motion is evaluated on a freshly sampled pose, never on the
// simulation transform. The caller restores the clip before the next frame.
export function poseLayer(bones) {
  const solve = limbSolver(),
    v = () => new T.Vector3()
  const rotation = new T.Quaternion(),
    target = v(),
    base = v(),
    rest = v(),
    joint = v()
  const limbs = ['l', 'r'].flatMap((side) =>
    [
      ['thigh', 'calf', 'foot'],
      ['upperarm', 'lowerarm', 'hand'],
    ].map(([a, b, c]) => ({
      a: bones[a + '_' + side],
      b: bones[b + '_' + side],
      tip: bones[c + '_' + side],
      position: v(),
      velocity: v(),
      radius: c === 'hand' ? 0.045 : 0.078,
    })),
  )
  let effort = 0,
    roll = 0,
    falling = false
  return {
    reset() {
      effort = roll = 0
      falling = false
    },
    // Raise the swinging knee, never the planted leg. A positive rise
    // measures the next half-step above the current support in model metres.
    climb(dt, rise, gait) {
      const amount = T.MathUtils.smoothstep(rise, 0.045, 0.32) * gait.move
      effort += (amount - effort) * (1 - Math.exp(-15 * dt))
      if (effort < 0.001) return
      bones.spine_02.rotateX(0.16 * effort)
      for (let i = 0; i < 2; i++) {
        const { a, b, tip } = limbs[i * 2]
        const phase = (gait.phase + i * 0.5) % 1
        const swing = Math.max(0, -Math.sin(phase * 2 * Math.PI)) * (1 - gait.contact(i))
        if (swing < 0.001) continue
        tip.getWorldPosition(target)
        target.y += 0.17 * effort * swing
        solve(a, b, tip, target, tip.getWorldQuaternion(rotation))
      }
    },
    // Damp the lateral wave slope rather than copying every chop to the neck.
    swim(dt, gain, slope) {
      if (gain <= 0) return
      roll += (T.MathUtils.clamp(slope, -0.32, 0.32) - roll) * (1 - Math.exp(-7 * dt))
      bones.spine_02.rotateZ(-roll * 0.54 * gain)
      bones.neck_01.rotateZ(-roll * 0.35 * gain)
    },
    // Partial ragdoll: the clip drives the torso and the poles, four end
    // effectors move under gravity with a damped spring and a floor contact.
    fall(dt, floor, gain, scale = 1) {
      const steps = Math.max(1, Math.ceil(Math.min(dt, 0.12) * 120))
      const h = Math.min(dt, 0.12) / steps
      const damping = Math.exp(-7 * h)
      for (const { a, b, tip, position, velocity, radius } of limbs) {
        tip.getWorldPosition(rest)
        base.setFromMatrixPosition(a.matrixWorld)
        joint.setFromMatrixPosition(b.matrixWorld)
        const reach = base.distanceTo(joint) + joint.distanceTo(rest) - 0.001
        if (!falling || position.distanceToSquared(rest) > 4 * scale * scale) {
          position.copy(rest)
          velocity.set(0, 0, 0)
        }
        for (let k = 0; k < steps; k++) {
          velocity.addScaledVector(target.subVectors(rest, position), 36 * h)
          velocity.y -= 9.81 * h
          velocity.multiplyScalar(damping)
          position.addScaledVector(velocity, h)
          target.subVectors(position, base)
          if (target.lengthSq() > reach * reach) {
            target.normalize()
            position.copy(base).addScaledVector(target, reach)
            velocity.addScaledVector(target, -Math.max(0, velocity.dot(target)))
          }
        }
        const ground = floor(position.x, position.z) + radius * scale
        if (position.y < ground) {
          position.y = ground
          velocity.y = Math.max(0, -velocity.y * 0.12)
          velocity.x *= 0.68
          velocity.z *= 0.68
        }
        target.lerpVectors(rest, position, T.MathUtils.clamp(gain, 0, 1))
        solve(a, b, tip, target, tip.getWorldQuaternion(rotation))
      }
      falling = true
    },
  }
}
