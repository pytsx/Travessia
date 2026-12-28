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
  let armContact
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
    reset() {yaw=pitch=chest=nod=0},
    restore() {
      if (saved) for (const { bone, value } of pose) bone.quaternion.copy(value)
    },
    save() {
      for (const { bone, value } of pose) value.copy(bone.quaternion)
      saved = true
    },
    // Directional source captures include a person looking over their
    // shoulder; that filmed gaze is not the caller's intent. Remove only
    // this yaw from the native locomotion pose before explicit look/aim.
    // Keep its pitch, torso/leg articulation and arm/weapon overlays.
    centerLocomotion(weight) {
      const gain=clamp(weight,0,1)
      if(gain<.001)return
      root.getWorldQuaternion(model)
      actual.copy(forward).applyQuaternion(bones.Head.getWorldQuaternion(parent)).applyQuaternion(rotation.copy(model).invert())
      const correction=clamp(-Math.atan2(actual.x,actual.z),-1.75,1.75)*gain*.94
      rotate(spine[2],0,correction*.43,0)
      rotate(spine[3],0,correction*.57,0)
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
    // Gesture-only anatomical contact. Equipment/physical contacts retain
    // the existing solver; this keeps the authored hand interaction stable.
    articulate(side, point, quaternion, gain = 1, options) {
      const { arm, elbow, hand } = arms[side === 'l' ? 0 : 1]
      ;(armContact ??= handContactSolver())(root, side, arm, elbow, hand, point, quaternion, gain, options)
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

// Quaternius arms have +Y along each limb and positive local X elbow flexion.
// The general two-bone solver selects its plane from the sampled elbow. For
// palm choreography that pole can cross the requested wrist ray, flipping
// the flexion plane by nearly 180 degrees. Use the body-relative anatomical
// elbow pole instead, then solve its actual hinge and carry axial twist in the
// forearm. Neither bone length nor gameplay/camera/action clock is changed.
function handContactSolver() {
  const v=()=>new T.Vector3(),q=()=>new T.Quaternion()
  const shoulder=v(),target=v(),axis=v(),pole=v(),hinge=v(),end=v(),upperDir=v(),foreDir=v(),flexDir=v(),cross=v(),tmp=v(),offset=v()
  const model=q(),armWorld=q(),elbowWorld=q(),handWorld=q(),parent=q(),local=q(),twist=q(),swing=q(),restArm=q(),restElbow=q(),restHand=q()
  const basis=new T.Matrix4(),up=new T.Vector3(0,1,0),bendAxis=new T.Vector3(1,0,0)
  const limit=T.MathUtils.clamp
  return (root,side,arm,elbow,hand,point,orientation,gain,options)=>{
    if(gain<=0)return
    arm.getWorldPosition(shoulder)
    elbow.getWorldPosition(hinge);hand.getWorldPosition(end)
    const a=shoulder.distanceTo(hinge),b=hinge.distanceTo(end)
    if(!(a>1e-5&&b>1e-5))return
    restArm.copy(arm.quaternion);restElbow.copy(elbow.quaternion);restHand.copy(hand.quaternion)
    root.getWorldQuaternion(model)
    // Unblended endpoint is later blended in joint space. This avoids an
    // additional IK singularity while interpolating from the relaxed hand.
    const scale=hand.getWorldScale(tmp).x
    handWorld.copy(orientation)
    // Refine contact after wrist constraint, rather than displacing the
    // authored palm center when the hand orientation changes.
    for(let iteration=0;iteration<(options?.wrist?1:4);iteration++){
      target.copy(point)
      if(!options?.wrist)target.sub(offset.copy(palmOffset(side)).applyQuaternion(handWorld).multiplyScalar(scale))
      axis.subVectors(target,shoulder)
      const requested=axis.length()
      if(requested<1e-4)axis.set(0,0,1).applyQuaternion(model)
      const distance=limit(requested,Math.max(Math.abs(a-b)+1e-4,(a+b)*.45),(a+b)*(options?.wrist ? .986 : .9))
      axis.normalize()
      pole.set((side==='l'?1:-1)*(options?.pole??1),-.85,options?.wrist?-.56:-.2).applyQuaternion(model).projectOnPlane(axis)
      if(pole.lengthSq()<.01)pole.set(0,-1,0).applyQuaternion(model).projectOnPlane(axis)
      pole.normalize()
      const along=(a*a+distance*distance-b*b)/(2*distance)
      hinge.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
      end.copy(shoulder).addScaledVector(axis,distance)
      upperDir.subVectors(hinge,shoulder).normalize();foreDir.subVectors(end,hinge).normalize()
      flexDir.copy(foreDir).projectOnPlane(upperDir).normalize()
      cross.crossVectors(upperDir,flexDir).normalize()
      basis.makeBasis(cross,upperDir,flexDir)
      armWorld.setFromRotationMatrix(basis)
      const bend=Math.acos(limit(upperDir.dot(foreDir),-1,1))
      elbowWorld.copy(armWorld).multiply(local.setFromAxisAngle(bendAxis,bend))
      // Decompose the desired wrist orientation relative to the bent elbow.
      // Forearm pronation is axial, not another lateral elbow bend; the hand
      // retains bounded wrist flexion and no arbitrary sleeve twist.
      local.copy(elbowWorld).invert().multiply(orientation).normalize()
      twist.set(0,local.y,0,local.w).normalize()
      // A bounded continuous axial response avoids the +/-pi branch cut.
      const roll=options?.wrist?limit(2*Math.atan2(twist.y*Math.sign(twist.w),Math.abs(twist.w)),-1.62,1.62)
        :1.35*2*twist.y*twist.w
      twist.setFromAxisAngle(up,roll);elbowWorld.multiply(twist)
      swing.copy(elbowWorld).invert().multiply(orientation).normalize()
      const wristMax=options?.wrist ? .78 : .95,angle=swing.angleTo(local.identity())
      handWorld.copy(elbowWorld).multiply(local.identity().slerp(swing,Math.min(1,wristMax/Math.max(angle,1e-6))))
    }
    arm.quaternion.copy(restArm).slerp(arm.parent.getWorldQuaternion(parent).invert().multiply(armWorld),gain)
    elbow.quaternion.copy(restElbow).slerp(local.copy(armWorld).invert().multiply(elbowWorld),gain)
    hand.quaternion.copy(restHand).slerp(local.copy(elbowWorld).invert().multiply(handWorld),gain)
    hand.updateWorldMatrix(true,true)
  }
}
