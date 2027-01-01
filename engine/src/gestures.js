import * as T from 'three'
import { turn } from './physics.js'
import { limbSolver } from './locomotion.js'
import { handInteractionSampler, resolveActionHands, oppositeHand } from './spell-hands.js'

const { clamp, smoothstep } = T.MathUtils
const bendAxis = new T.Vector3(1, 0, 0)
const limbAxis = new T.Vector3(0, 1, 0)
// Reference perspective for the neutral guard, in units at one metre.
const halfHeight = 0.74
const halfWidth = (halfHeight * 16) / 9
const halfPi = Math.PI / 2

// Local rotations from the CC0 Quaternius Universal Animation Library. Sample
// independently of the locomotion mixer so a slash doesn't turn the feet or
// pull the camera through the full-body clip's lunge.
function channel(clip, name) {
  const curve = clip.tracks.find((t) => t.name === name + '.quaternion').createInterpolant()
  const q = new T.Quaternion()
  return (phase) => q.fromArray(curve.evaluate(phase * clip.duration)).normalize()
}

function armClip(clip, side) {
  return { elbow: channel(clip, 'lowerarm_' + side), wrist: channel(clip, 'hand_' + side) }
}

// Normalized time, shoulder sweep, elevation, elbow bend, forearm roll,
// wrist flexion and weight of the original clip. Angles in radians.
// The elbow leads on preparation and the blade trails on recovery.
function trajectory(keys) {
  return new T.CubicInterpolant(
    keys.map(([time]) => time),
    keys.flatMap((key) => key.slice(1)),
    keys[0].length - 1,
  )
}
// Stretch the fastest part of Sword_Attack across the cutting arc.
const cut = new T.LinearInterpolant([0, 0.28, 0.51, 1], [0, 0.235, 0.3, 0.7], 1)
const slash = trajectory([
  [0, 0, 0, 0, 0, 0, 0],
  [0.19, -0.27, -0.05, 0.48, -0.36, 0.16, 0.14],
  [0.3, -0.2, 0.16, 0.28, -0.26, 0.1, 0.28],
  [0.47, 0.49, 0.68, -0.56, -0.52, -0.32, 0.68],
  [0.61, 1.03, 0.39, -0.42, -0.68, -0.29, 0.58],
  [0.76, 0.71, 0.09, -0.18, -0.43, -0.2, 0.34],
  [1, 0, 0, 0, 0, 0, 0],
])
const cast = trajectory([
  [0, 0, 0, 0, 0, 0, 0],
  [0.18, 0.18, -0.22, 0.62, 0.49, -0.05, 0.12],
  [0.31, 0.32, 0.17, 0.09, 0.57, 0.19, 0.29],
  [0.45, 0.39, 0.68, -0.74, 0.24, 0.34, 0.72],
  [0.59, 0.36, 0.58, -0.49, 0.31, 0.27, 0.63],
  [0.78, 0.22, 0.15, -0.08, 0.43, 0.12, 0.22],
  [1, 0, 0, 0, 0, 0, 0],
])

// Create in bind pose. Call after the base pose and before closing fingers
// around equipment. Only rotations change, never bone translations or scale.
export function playerGestures(bones, clips) {
  const root = bones.root.parent
  const arms = ['l', 'r'].map((side) => {
    const shoulder = bones['clavicle_' + side]
    return {
      side,
      shoulder,
      rest: root
        .getWorldQuaternion(new T.Quaternion())
        .invert()
        .multiply(shoulder.getWorldQuaternion(new T.Quaternion())),
      arm: bones['upperarm_' + side],
      elbow: bones['lowerarm_' + side],
      wrist: bones['hand_' + side],
    }
  })
  const fingers = clips.cast.tracks
    .filter(({ name }) => /^(index|middle|ring|pinky|thumb)_0[123]_[lr]\.quaternion$/.test(name))
    .map(({ name }) => {
      const joint = name.split('.')[0]
      return {
        side:joint.at(-1),
        bone: bones[joint],
        rest: joint.includes('_01_') ? bones[joint].quaternion.clone() : null,
        sample: channel(clips.cast, joint),
      }
    })
  const interactHands = handInteractionSampler(bones, clips)
  const attack=Object.fromEntries(['l','r'].map(s=>[s,armClip(clips.attack,s)]))
  const prepare=Object.fromEntries(['l','r'].map(s=>[s,armClip(clips.prepare,s)]))
  const shoot=Object.fromEntries(['l','r'].map(s=>[s,armClip(clips.cast,s)]))
  const model = new T.Quaternion(),
    parent = new T.Quaternion(),
    rotation = new T.Quaternion()
  const euler = new T.Euler()
  const aimFrame = new T.Quaternion()
  const twistArm = new T.Quaternion()
  let block = 0
  let passiveArms, solve

  function orient(bone, gain) {
    bone.parent.getWorldQuaternion(parent)
    bone.quaternion.slerp(parent.invert().multiply(model).multiply(rotation), gain)
  }

  function rotateTorso(bone, x, y) {
    if (!x && !y) return
    bone.parent.getWorldQuaternion(parent).invert().multiply(model)
    rotation.setFromEuler(euler.set(x, y, 0, 'YXZ'))
    bone.quaternion.premultiply(rotation.premultiply(parent).multiply(parent.invert()))
  }

  function pose(
    dt,
    gait,
    {
      camera,
      first = !!camera,
      presentation,
      handInteraction, readyHandInteraction,readyHandGain, actionHands, casting = false, heavy = false,
      armed = false,
      guard = false,
      magic = false,
      charge = 0,
      swap = 0,
      attackPhase = 0,
      castPhase = 0,
      pitch = 0,
      yaw = 0,
    } = {},
  ) {
    const slots=resolveActionHands(actionHands),shared=slots.weapon===slots.magic
    const strikeSide=shared&&magic&&!armed?oppositeHand(slots.magic):slots.weapon
    const spellSide=shared&&armed?oppositeHand(slots.weapon):slots.magic
    block = T.MathUtils.damp(block, Number(guard&&(!shared||armed)), 22, Math.max(0, dt))
    const strike = clamp(shared&&!armed?0:attackPhase, 0, 1)
    const spell = clamp(shared&&armed?0:charge > 0 ? 0.03 + 0.24 * charge : castPhase, 0, 1)
    if (!first && !strike && !spell && block < 0.001 && !(handInteraction && casting && magic && !armed)) {
      interactHands({handInteraction,readyHandInteraction,readyHandGain,armed,magic,charge,casting,heavy,castPhase,pitch,yaw},dt)
      return
    }
    const cutTime = cut.evaluate(strike)[0]
    const swing = slash.evaluate(strike)
    const launch = cast.evaluate(spell)
    const aim = clamp(pitch, first ? -1.49 : -1.1, 1.1)
    const heading = clamp(turn(0, yaw), -0.68, 0.68)
    // Pitch the entire guard before sweeping the shoulders. Applying all
    // pitch to each arm after its sweep collapses the lateral separation
    // by cos(pitch), pinning both elbows to the ribs at a vertical aim.
    const lowering = first ? smoothstep(-aim, 0.2, 1.42) : 0
    const down = first ? smoothstep(-aim, 0.75, 1.49) : 0
    const tilt = -aim * lowering
    aimFrame.setFromEuler(euler.set(tilt, heading, 0, 'YXZ'))
    const release = smoothstep(spell, 0.2, 0.4)
    const open = release * (1 - smoothstep(spell, 0.65, 1))
    const shootTime = clamp((spell - 0.3) / 0.7, 0, 1)
    // Ease only the knuckles out of the idle fist. Keep the fingertips curved.
    if ((armed || magic) && first) {
      for (const { bone, rest, side } of fingers) if (rest && side===spellSide) bone.quaternion.slerp(rest, 0.42)
    }
    if (open > 0)
      for (const { bone, sample, side } of fingers) if(side===spellSide) bone.quaternion.slerp(sample(shootTime), open)
    // Fold the guard in and raise it for a narrow lens without changing its FOV.
    const narrow = camera
      ? clamp(halfWidth - 1 / camera.projectionMatrix.elements[0], -0.26, 0.45)
      : 0
    const zoom = camera ? clamp(halfHeight - 1 / camera.projectionMatrix.elements[5], 0, 0.2) : 0
    const stance = first ? (armed || magic ? 1 : 0.56) : 0
    const high = smoothstep(aim, 0, 1.12)
    const step = Math.sin(gait.phase * 2 * Math.PI) * gait.move * (first ? presentation?.stepWeight ?? 1 : 1)
    root.getWorldQuaternion(model)
    // Ease out of the running lean when looking over the chest. The
    // upper spine remains free to lead the cut and counter-rotate on cast.
    const { move, run } = gait
    rotateTorso(bones.spine_01, -down * (move * 0.04 + run * 0.04), 0)
    rotateTorso(bones.spine_02, 0, swing[0] * 0.24 - launch[5] * 0.26)

    const strideLift = (move * 0.47 + run * 0.36) * (1 - lowering * 0.82)
    const shoulderLift = 0.13 + high * 0.85 + zoom * 0.2 + down * 0.48 + strideLift
    const shoulderBack = 0.31 + move * 0.37 - high * 0.44 + down * (0.28 - move * 0.25)
    const width =
      (move + run) * 0.18 - narrow * 0.59 - high * 0.19 + down * 0.38 - lowering * move * 0.22
    const elbowBend = 0.53 + move * 0.12 + down * (0.07 - move * 0.16)
    const forearmLift = zoom * (0.82 + down * move * 0.63) - high * 0.14
    const armPitch = aim + tilt + down * (0.18 + move * 0.18) - (lowering - down) * move * 0.32
    for (const { side, shoulder, rest, arm, elbow, wrist } of arms) {
      const right = side === 'r',
        sign = right ? 1 : -1
      const strikeRole=side===strikeSide
      const phase = strikeRole ? strike : spell
      const gain = first
        ? (presentation?.[side] ?? 1)
        : Math.max(strikeRole ? block : 0, smoothstep(phase, 0, 0.2) * (1 - smoothstep(phase, 0.74, 1)))
      if (gain < 0.001) continue
      const [sweep, lift, bend, roll, flex, weight] = strikeRole ? swing : launch
      const guardGain = strikeRole ? block : 0
      // Unwind the wide stance on the active side only. Keep the other
      // elbow out through the strike and blend back during recovery.
      const ready = stance * (1 - smoothstep(phase, 0.13, 0.47) + smoothstep(phase, 0.65, 1))
      const spread = ready * (1 - guardGain * 0.73) * (1 - 0.53 * high)
      const reach =
        first && !strikeRole ? smoothstep(spell, 0.19, 0.46) * (1 - smoothstep(spell, 0.55, 0.86)) : 0
      const flare = -sign * (0.94 - down * (0.1 + move * 0.12)) * spread + reach * 1.16
      const raise =
        spread * shoulderLift - 0.16 * Math.sin(Math.PI * swap) + (strikeRole ? 0 : 0.055 * charge)
      const retract = spread * shoulderBack + reach * 0.51
      const movement = sign * step * 0.08 * (1 - weight)
      rotation
        .setFromEuler(
          euler.set(
            -aim * 0.32,
            sign * (0.57 - retract + 0.36 * weight) + heading * 0.45,
            -sign * raise,
            'YXZ',
          ),
        )
        .multiply(rest)
      orient(shoulder, gain)

      // Bind +Y runs down the limb. Point it forward (+Z in actor space),
      // then lift from the shoulder and bend around the elbow's local X.
      const tuck = strikeRole ? launch[5] : swing[5]
      const stanceLift = (armed || (magic && !strikeRole) ? 0.405 : 0.1) * spread + forearmLift * ready
      const outward = (right ? 0.68 : 0.8) + width
      const elevation =
        armPitch -
        0.42 +
        stanceLift +
        lift +
        down * weight * 0.55 +
        reach * 0.12 -
        tuck * 0.23 +
        movement +
        guardGain * 0.26
      const sweepYaw =
        sign * (sweep - 0.08 - outward * spread - reach * 0.53) +
        guardGain * (first ? 0.56 + zoom * 0.3 : 0.38)
      rotation.setFromEuler(euler.set(elevation - halfPi, Math.PI + sweepYaw, 0, 'YXZ'))
      rotation.premultiply(aimFrame)
      rotation.multiply(twistArm.setFromAxisAngle(limbAxis, flare))
      orient(arm, gain)

      // Rotate the upper arm about its long axis to move the elbow out,
      // then counter-rotate the forearm so the grip still faces forward.
      const curl = (elbowBend + 0.06 * smoothstep(phase, 0, 0.19)) * spread
      const gripRoll = roll - flare + (right ? 0.52 : -1.35) * spread
      rotation.setFromEuler(
        euler.set(1.06 + curl + bend + tuck * 0.14 - movement * 0.6, gripRoll, 0, 'XYZ'),
      )
      if (weight > 0)
        rotation.slerp(
          strikeRole
            ? attack[side].elbow(cutTime)
            : prepare[side].elbow(spell / 0.3).slerp(shoot[side].elbow(shootTime), release),
          weight,
        )
      // Preserve a bend through release so the casting arm still crosses the frame diagonally.
      if (reach > 0) {
        rotation.premultiply(twistArm.setFromAxisAngle(bendAxis, 0.76 * reach))
      }
      elbow.quaternion.slerp(rotation, gain)
      rotation.setFromEuler(
        euler.set(
          (side===slots.weapon && armed ? -0.55 - 0.17 * spread : -0.24) + flex,
          side===slots.weapon && armed ? 0.24 - guardGain * 1.05 - sweep * 0.68 : -0.14 * sign,
          sign * (0.12 - (right ? 0.24 : 0.42) * spread),
          'XYZ',
        ),
      )
      if (weight > 0)
        rotation.slerp(
          strikeRole
            ? attack[side].wrist(cutTime)
            : prepare[side].wrist(spell / 0.3).slerp(shoot[side].wrist(shootTime), release),
          weight,
        )
      wrist.quaternion.slerp(rotation, gain)
      // Camera-local low carry. Rotate the intact joint chain (not the
      // wrist or sword socket), preserving actual grip and limb proportions.
      if (first && presentation) {
        const carry=side===slots.weapon?(presentation.carry ?? 0):0, lag=presentation.lag?.[side]
        rotateTorso(arm,.84*carry+(lag?.pitch ?? 0),-.88*carry+(lag?.yaw ?? 0))
      }
    }
    if(first&&presentation?.stepWeight<.999){
      // The spine changes clips on landing. Let only the passive wrist
      // settle in view space, using the existing length-preserving solver.
      passiveArms??=arms.map(a=>({...a,last:new T.Vector3(),target:new T.Vector3()}))
      for(const {side,arm,elbow,wrist,last,target} of passiveArms){
        const gain=presentation.lag?.[side]?.landing
        wrist.getWorldPosition(target)
        if(gain>.001){
          solve??=limbSolver()
          solve(arm,elbow,wrist,target.lerp(last,gain),wrist.getWorldQuaternion(rotation))
        }
        last.setFromMatrixPosition(wrist.matrixWorld)
      }
    }
    interactHands({handInteraction,readyHandInteraction,readyHandGain,armed,magic,charge,casting,heavy,castPhase,pitch,yaw},dt)
  }
  pose.prepareHandInteraction=profile=>interactHands.prepare(profile)
  return pose
}
