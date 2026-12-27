import { expressiveMotion } from './expressive-motion.js'
import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { palmOffset } from './upper-body.js'
import { createHandGestureSampler, standardHandCatalog } from './hand-poses.js'
import { bodyCatalog, bodyFrame } from './body-catalog.js'

const entries = Object.values(bodyCatalog.actions)
export const bodyClips = Object.freeze([...new Set(entries.filter(d => d.mask.lower.length).map(d => d.clip))])
const finite = p => p && [p.x,p.y,p.z].every(Number.isFinite)
const validTarget = (step, target) => target?.authorized === true && target.targetId === step.target &&
  finite(target.position) && (target.orientation == null || (finite(target.orientation) &&
    Number.isFinite(target.orientation.w) && Math.abs(Math.hypot(target.orientation.x,target.orientation.y,
      target.orientation.z,target.orientation.w)-1)<1e-3))
const { smoothstep } = MathUtils
// Palm frames for the two different native forearm rolls, in model space.
const gripFrame = {
  l: new Quaternion().setFromEuler(new Euler(1.84,-1.29,.86)),
  r: new Quaternion().setFromEuler(new Euler(1.67,.49,-.15)),
}

// Bind once to an actor's existing groundActionMotion (or character.motion).
// The native controller restores the previous unmodified pose before each call.
export function createBodyActions({root,bones}, clips, motion, hands = standardHandCatalog) {
  const model = new Quaternion(), local = new Quaternion(), rotation = new Quaternion()
  const angles = new Euler(), frame = new Quaternion(), point = new Vector3(), helper = new Vector3()
  const center = new Vector3(), axis = new Vector3(0,1,0)
  const offsets = { l:palmOffset('l'), r:palmOffset('r') }
  const gestures = new Map(), samples = new Map()
  for (const def of entries) {
    for (const name of [def.gesture, def.open, def.close]) if (name) for (const side of ['l','r']) {
      const id = name + '-' + side
      if (!gestures.has(id)) gestures.set(id, createHandGestureSampler(bones, clips, hands, id))
    }
    if (def.clip && !def.mask.lower.length && clips[def.clip]) {
      // Only local spine and clavicle channels, never the source root, gait or fingers.
      const clip = clips[def.clip]
      for (const name of [...def.mask.trunk,'clavicle_l','clavicle_r']) {
        const track = clip.tracks.find(t => t.name === name + '.quaternion')
        if (track) samples.set(def.clip + ':' + name, track.createInterpolant())
      }
    }
  }
  function lean(bone, x, y, z) {
    local.copy(bone.parent.getWorldQuaternion(rotation)).invert().multiply(model)
    rotation.setFromEuler(angles.set(x,y,z,'YXZ'))
    bone.quaternion.premultiply(frame.copy(local).multiply(rotation).multiply(local.invert()))
  }
  function reference(bone, def, phase, gain) {
    if (!def.clip) return
    const sample = samples.get(def.clip + ':' + bone.name)
    if (sample) bone.quaternion.slerp(local.fromArray(sample.evaluate(phase * clips[def.clip].duration)).normalize(), gain * .32)
  }
  let expressive
  function arm(upper, row, side, target) {
    const { step, phase, gain } = row, { def } = step
    const sign = side === 'l' ? 1 : -1
    const shoulder = bones['clavicle_'+side]
    reference(shoulder, def, phase, gain)
    lean(shoulder,0,-sign * gain * .075,sign * gain * .045)
    if (def.ik === 'palm') {
      point.copy(target.position)
    } else {
      center.copy(bones.upperarm_l.getWorldPosition(helper)).add(bones.upperarm_r.getWorldPosition(helper)).multiplyScalar(.5)
      root.worldToLocal(center)
      point.fromArray(def.pose)
      if (def.swing) point.addScaledVector(helper.fromArray(def.swing),Math.sin(phase * Math.PI * 2 * def.cycles))
      point.x *= sign
      if (target) {
        // Point along the supplied ray, without representing remote contact.
        point.copy(target.position)
        root.worldToLocal(point).sub(center).setLength(.51)
      }
      root.localToWorld(point.add(center))
    }
    if (target?.orientation) frame.copy(target.orientation).normalize()
    else if (def.ik === 'palm') frame.copy(model).multiply(gripFrame[side])
    else {
      const pitch = step.action === 'wave' ? .28 : 1.16
      frame.copy(model).multiply(local.setFromEuler(angles.set(pitch,0,-sign*.18)))
      if (def.ik === 'aim') {
        helper.copy(point).sub(bones['upperarm_'+side].getWorldPosition(center)).normalize()
        frame.setFromUnitVectors(axis,helper)
      }
    }
    upper.articulate(side,point,frame,gain)
    const next = def.open || def.close
    const blend = next ? smoothstep(phase,def.markers.contact-.12,def.markers.contact+.12) : 0
    gestures.get(def.gesture+'-'+side)(phase,{gain})
    if (blend) gestures.get(next+'-'+side)(phase,{gain:gain*blend})
    if (def.ik !== 'palm') return
    const error = bones['hand_'+side].localToWorld(helper.copy(offsets[side])).distanceTo(point)
    return { side, error, aligned: error <= .015 }
  }

  // No remembered claim or target: cancellation/revocation can never replay
  // an operation. The host may provide a normalized fade while cancelling.
  return function pose(dt, body, recipe, elapsed, { resolve, occupied = [], fade = 1, ...base } = {}) {
    if (!Array.isArray(occupied) || occupied.some(s=>s!=='l'&&s!=='r') ||
        !Number.isFinite(fade) || fade < 0 || fade > 1) throw TypeError('Invalid body inputs')
    const walking = base.walking ?? body.moving > .025
    const grounded = base.grounded ?? body.grounded !== false
    const flying = base.flying ?? !grounded
    const claimed = new Set(occupied), overlays = [], status = []
    let posture, trunk = occupied.length > 0
    for (const row of bodyFrame(recipe, elapsed)) {
      const {step} = row, {def} = step
      const result = { index:step.index, action:step.action, target:step.target, phase:row.phase, limbs:[] }
      status.push(result)
      const full = def.mask.lower.length > 0
      // A lower-priority posture still supplies legs below a social or
      // interaction overlay. External reservations always take precedence.
      const limbs = step.limbs.filter(s=>!claimed.has(s))
      if (base.dead || fade === 0) result.fallback = 'cancelled'
      else if (def.restrictions.grounded && (!grounded || flying)) result.fallback = 'airborne'
      else if (def.restrictions.stationary && (walking || body.moving > .025)) result.fallback = 'moving'
      else if (full ? (posture || occupied.length) : !limbs.length) result.fallback = 'occupied'
      else if (full && !clips[def.clip]) result.fallback = 'missing-clip'
      if (result.fallback) continue
      const target = step.target ? resolve?.(step) : null
      if (step.target && !validTarget(step,target)) { result.fallback = 'unavailable'; continue }
      if (def.ik === 'palm') {
        const goal = root.worldToLocal(helper.copy(target.position))
        if (Math.hypot(goal.x - (step.side === 'l' ? .18 : -.18), goal.y - 1.36, goal.z) > .86) {
          result.fallback = 'out-of-reach'
          continue
        }
      }
      if (def.ik === 'seat') {
        // Reject a support outside the baked seated pelvis envelope. Never
        // shift the actor toward furniture, even when the host accepts it.
        const support = root.worldToLocal(helper.copy(target.position))
        if (Math.hypot(support.x,support.y-.54,support.z+.33) > .10) {
          result.fallback = 'misaligned-seat'
          continue
        }
      }
      result.limbs = limbs
      for (const side of limbs) claimed.add(side)
      if (full) {
        const descent=recipe.style==='observed' && step.action==='crouch'
        const load=descent?MathUtils.smootherstep(row.phase,0,.42)*(1-MathUtils.smootherstep(row.phase,.56,.98)):1
        posture = {action:def.clip, progress:row.progress, contextWeight:step.intensity*fade*load,
          response:4/step.transition}
      }
      else overlays.push({ ...row, gain:row.gain*fade, target, result, spine:!trunk })
      trunk = true
    }
    function composeBody(upper) {
      root.getWorldQuaternion(model)
      const study=recipe.style==='observed' && !posture && overlays.length<=1 && !occupied.length &&
        !flying && grounded && !base.dead && !base.toolPose && !base.gesture && !base.presentPose && fade>0
      const continuous=study && recipe.steps.every(s=>s.def.category==='social' && s.intensity>0 && !s.target)
      if(continuous && !status.length && elapsed<=recipe.duration){
        expressive??=expressiveMotion(root,bones,clips,hands,lean)
        expressive(upper,null,recipe,dt,fade)
      }
      for (const row of overlays) {
        const {step, gain, phase, spine} = row
        if (!spine) continue
        if(study){
          expressive??=expressiveMotion(root,bones,clips,hands,lean)
          if(expressive(upper,row,recipe,dt,fade,!walking,continuous)){row.performed=true;continue}
        }
        const [x,y,z] = step.def.tilt
        const sign = step.side === 'l' ? -1 : 1
        const load = gain * (.72 + .28 * Math.sin(Math.PI * phase)) / step.def.mask.trunk.length
        for (const name of step.def.mask.trunk) {
          reference(bones[name],step.def,phase,gain)
          lean(bones[name], x*load, sign*y*load, sign*z*load)
        }
      }
      for (const row of overlays) if(!row.performed)for (const side of row.result.limbs) {
        const contact = arm(upper,row,side,row.target)
        if (contact) row.result.palm = contact
      }
    }
    motion(dt,body,{walking,grounded,flying,...base,...posture,composeBody})
    return status
  }
}
